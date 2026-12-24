import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { collectResendAddresses, matchAssignedResendMailbox } from "../_shared/resend-recipient.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-bridgefort-cron-key",
  "Content-Type": "application/json",
};

function jsonResponse(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: corsHeaders });
}

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  if (req.method !== "POST") return jsonResponse({ error: "Method not allowed" }, 405);

  try {
    const authHeader = req.headers.get("Authorization") || "";
    const cronKey = req.headers.get("x-bridgefort-cron-key") || "";
    if (!authHeader.startsWith("Bearer ") || !cronKey) {
      return jsonResponse({ error: "Unauthorized" }, 401);
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    const resendApiKey = Deno.env.get("RESEND_API_KEY");
    if (!supabaseUrl || !serviceKey || !resendApiKey) {
      throw new Error("Required server configuration is missing");
    }

    const supabase = createClient(supabaseUrl, serviceKey);
    const { data: tokenValid, error: tokenError } = await supabase.rpc(
      "is_valid_gmail_sync_cron_token",
      { p_token: cronKey },
    );
    if (tokenError || tokenValid !== true) {
      return jsonResponse({ error: "Unauthorized" }, 401);
    }

    const body = await req.json().catch(() => ({}));
    const emailId = String(body?.emailId || "").trim();
    if (!/^[a-zA-Z0-9_-]{1,128}$/.test(emailId)) {
      return jsonResponse({ error: "A valid Resend receiving emailId is required" }, 400);
    }

    const detailResponse = await fetch(
      `https://api.resend.com/emails/receiving/${encodeURIComponent(emailId)}`,
      { headers: { Authorization: `Bearer ${resendApiKey}` } },
    );
    if (!detailResponse.ok) {
      const detail = (await detailResponse.text()).slice(0, 300);
      return jsonResponse({
        error: "Resend could not return the requested inbound email",
        resendStatus: detailResponse.status,
        detail,
      }, detailResponse.status === 404 ? 404 : 502);
    }

    const detail = await detailResponse.json();
    const recipients = collectResendAddresses(detail?.received_for, detail?.to);
    const { data: assignedMailboxes, error: mailboxError } = await supabase
      .from("admin_mailboxes")
      .select("mailbox_email")
      .eq("status", "active");
    if (mailboxError) throw new Error("Unable to verify active mailbox assignments");

    const accountEmail = matchAssignedResendMailbox(
      recipients,
      (assignedMailboxes || []).map((row: any) => String(row.mailbox_email || "")),
    );
    const now = new Date().toISOString();
    const createdAt = detail?.created_at || detail?.received_at || now;
    const fromRaw = Array.isArray(detail?.from) ? String(detail.from[0] || "") : String(detail?.from || "");
    const senderEmail = collectResendAddresses(fromRaw)[0] || fromRaw;
    const fromName = fromRaw.match(/^\s*["']?([^"<]+?)["']?\s*</)?.[1]?.trim() || null;
    const subject = String(detail?.subject || "(No Subject)");

    if (!accountEmail) {
      await supabase.from("email_delivery_webhook_events").upsert({
        provider: "resend",
        provider_event_id: `recovery:${emailId}`,
        event_type: "email.received",
        provider_message_id: emailId,
        payload: { recovery: true, email_id: emailId, recipients, sender: senderEmail, subject },
        received_at: createdAt,
        processed_at: now,
        processing_error: "No active mailbox assignment matched the inbound recipient",
      }, { onConflict: "provider,provider_event_id" });
      return jsonResponse({ recovered: false, matched: false, recipientCount: recipients.length });
    }

    const { data: existing, error: existingError } = await supabase
      .from("admin_emails")
      .select("id")
      .eq("source", "resend")
      .eq("external_ref", emailId)
      .maybeSingle();
    if (existingError) throw existingError;
    if (existing) {
      return jsonResponse({ recovered: false, duplicate: true, mailbox: accountEmail });
    }

    const attachments: any[] = [];
    const attachmentListResponse = await fetch(
      `https://api.resend.com/emails/receiving/${encodeURIComponent(emailId)}/attachments`,
      { headers: { Authorization: `Bearer ${resendApiKey}` } },
    );
    if (attachmentListResponse.ok) {
      const attachmentPayload = await attachmentListResponse.json();
      const items: any[] = Array.isArray(attachmentPayload)
        ? attachmentPayload
        : (attachmentPayload?.data || []);
      for (const item of items) {
        try {
          if (!item?.download_url) continue;
          const fileResponse = await fetch(item.download_url);
          if (!fileResponse.ok) continue;
          const bytes = new Uint8Array(await fileResponse.arrayBuffer());
          const filename = String(item.filename || "attachment")
            .replace(/[\\/]+/g, "_")
            .replace(/[^a-zA-Z0-9._ -]/g, "_")
            .slice(0, 180) || "attachment";
          const attachmentId = String(item.id || crypto.randomUUID()).replace(/[^a-zA-Z0-9_-]/g, "_");
          const storagePath = `${emailId}/${attachmentId}-${filename}`;
          if (bytes.byteLength > 10 * 1024 * 1024) {
            console.warn("Skipping recovered attachment above 10 MB", filename);
            continue;
          }
          const { error: uploadError } = await supabase.storage
            .from("email-attachments")
            .upload(storagePath, bytes, {
              contentType: item.content_type || "application/octet-stream",
              upsert: true,
            });
          if (uploadError) continue;
          attachments.push({
            id: item.id || null,
            filename,
            content_type: item.content_type || "application/octet-stream",
            content_disposition: item.content_disposition || null,
            size: bytes.byteLength,
            storage_path: storagePath,
          });
        } catch (attachmentError) {
          console.warn("Could not recover one inbound attachment", attachmentError);
        }
      }
    }

    const textBody = String(detail?.text || "");
    const htmlBody = typeof detail?.html === "string" ? detail.html : null;
    const { error: insertError } = await supabase.from("admin_emails").upsert({
      from_email: senderEmail,
      from_name: fromName,
      to_email: accountEmail,
      to_name: "Admin",
      account_email: accountEmail,
      subject,
      body: textBody || htmlBody || "",
      html: htmlBody,
      folder: "inbox",
      source: "resend",
      external_ref: emailId,
      attachments,
      is_read: false,
      is_starred: false,
      created_at: createdAt,
      updated_at: now,
    }, { onConflict: "source,external_ref,gmail_scope" });
    if (insertError) throw insertError;

    const { error: auditError } = await supabase.from("email_delivery_webhook_events").upsert({
      provider: "resend",
      provider_event_id: `recovery:${emailId}`,
      event_type: "email.received",
      provider_message_id: emailId,
      payload: {
        email_id: emailId,
        recipients,
        matched_mailbox: accountEmail,
        sender: senderEmail,
        subject,
      },
      received_at: createdAt,
      processed_at: now,
      processing_error: null,
    }, { onConflict: "provider,provider_event_id" });
    if (auditError) console.warn("Recovered email but could not save recovery audit", auditError);

    return jsonResponse({
      recovered: true,
      mailbox: accountEmail,
      subject,
      sender: senderEmail,
      receivedAt: createdAt,
      attachmentCount: attachments.length,
    });
  } catch (error) {
    console.error("Resend inbound recovery failed", error);
    return jsonResponse({ error: error instanceof Error ? error.message : "Recovery failed" }, 500);
  }
});
