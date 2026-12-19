import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { gmailFetch, b64UrlEncode, parseMessage, stripHtml } from "../_shared/gmail.ts";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const assigned = (v: string | null | undefined) =>
  (v || "").split(/[,;\n]+/).map(x => x.trim().toLowerCase()).filter(Boolean);

function foldHeader(value: string) {
  return value.replace(/\r?\n/g, " ").trim();
}

function wrapBase64(value: string, width = 76) {
  const out: string[] = [];
  for (let i = 0; i < value.length; i += width) out.push(value.slice(i, i + width));
  return out.join("\r\n");
}

function utf8Base64(value: string) {
  const bytes = new TextEncoder().encode(value);
  let binary = "";
  bytes.forEach(b => binary += String.fromCharCode(b));
  return wrapBase64(btoa(binary));
}

function extractSenderEmail(value: string) {
  const bracketed = value.match(/<([^<>\s]+@[^<>\s]+)>/);
  const candidate = (bracketed?.[1] || value).trim().toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(candidate) ? candidate : "";
}

async function acknowledgeGmailInbound(svc: any, mailboxEmail: string, googleAccountEmail: string, googleMailboxId: string, message: any, headers: Record<string, string>) {
  const senderEmail = extractSenderEmail(headers.from || "");
  const localPart = senderEmail.split("@")[0] || "";
  const autoSubmitted = (headers["auto-submitted"] || "").toLowerCase();
  const precedence = (headers.precedence || "").toLowerCase();
  const isAutomated = (autoSubmitted !== "" && autoSubmitted !== "no")
    || ["bulk", "list", "junk"].includes(precedence)
    || !!headers["list-id"]
    || /^(no[-_.]?reply|do[-_.]?not[-_.]?reply|mailer[-_.]?daemon|postmaster|bounce|notifications?)$/i.test(localPart);
  if (!senderEmail || isAutomated || senderEmail === mailboxEmail || senderEmail === googleAccountEmail) return;

  const eventKey = `gmail-inbound-ack:${mailboxEmail}:${message.id}`;
  const now = new Date().toISOString();
  const { data: inserted, error: insertError } = await svc.from("email_delivery_events").insert({
    event_key: eventKey,
    recipient_email: senderEmail,
    recipient_name: headers.from || null,
    provider: "gmail",
    sender_email: mailboxEmail,
    sender_name: "Bridgefort Homes Development Ltd",
    template_key: "department_inbound_acknowledgement",
    source_function: "gmail-sync",
    source_reference: String(message.id),
    status: "sending",
    attempt_count: 1,
    retryable: false,
    metadata: { direction: "inbound_acknowledgement", mailbox_email: mailboxEmail, thread_id: message.threadId || null },
    payload: { provider: "gmail", mailbox_email: mailboxEmail },
    queued_at: now,
    updated_at: now,
  }).select("id").maybeSingle();

  let eventId = inserted?.id || null;
  if (insertError?.code === "23505") {
    // Retry a prior failed acknowledgement once; a row still marked "sending"
    // is treated as in-flight to avoid concurrent duplicate replies.
    const { data: retried } = await svc.from("email_delivery_events")
      .update({ status: "sending", attempt_count: 2, error_message: null, updated_at: now })
      .eq("event_key", eventKey).eq("status", "failed").select("id").maybeSingle();
    eventId = retried?.id || null;
  } else if (insertError) {
    console.warn("Could not claim Gmail auto-acknowledgement:", insertError.message);
    return;
  }
  if (!eventId) return;

  const subject = "We have received your message";
  const html = "<p>Thank you for contacting <strong>Bridgefort Homes Development Ltd</strong>.</p><p>We have received your email and our team is currently reviewing your message. We will get back to you within the next 24 hours.</p><p>Kind regards,<br><strong>Bridgefort Homes Development Ltd</strong></p>";
  try {
    const raw = b64UrlEncode(buildMimeMessage({
      from: "Bridgefort Homes Development Ltd <" + mailboxEmail + ">",
      to: senderEmail,
      subject,
      html,
    }));
    const sent = await gmailFetch(svc, mailboxEmail, "/users/me/messages/send", {
      method: "POST",
      body: JSON.stringify({ raw, threadId: message.threadId }),
    }, googleAccountEmail, googleMailboxId);
    await svc.from("email_delivery_events").update({
      status: "sent",
      provider_message_id: sent?.id || null,
      sent_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      last_provider_event_type: "gmail.sent",
    }).eq("id", eventId);
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    await svc.from("email_delivery_events").update({
      status: "failed",
      error_message: reason.slice(0, 1500),
      updated_at: new Date().toISOString(),
    }).eq("id", eventId);
    console.warn("Gmail departmental acknowledgement failed:", reason);
  }
}

function buildMimeMessage({
  from, to, cc, bcc, subject, html,
}: {
  from: string; to: string; cc?: string; bcc?: string; subject: string; html: string;
}) {
  const boundary = `=_Bridgefort_${crypto.randomUUID().replace(/-/g, "")}`;
  const plain = stripHtml(html) || " ";
  const lines = [
    `From: ${foldHeader(from)}`,
    `To: ${foldHeader(to)}`,
    cc ? `Cc: ${foldHeader(cc)}` : "",
    bcc ? `Bcc: ${foldHeader(bcc)}` : "",
    `Subject: ${foldHeader(subject)}`,
    "MIME-Version: 1.0",
    `Content-Type: multipart/alternative; boundary="${boundary}"`,
    "",
    `--${boundary}`,
    'Content-Type: text/plain; charset="UTF-8"',
    "Content-Transfer-Encoding: base64",
    "",
    utf8Base64(plain),
    "",
    `--${boundary}`,
    'Content-Type: text/html; charset="UTF-8"',
    "Content-Transfer-Encoding: base64",
    "",
    utf8Base64(html),
    "",
    `--${boundary}--`,
    "",
  ];
  return lines.join("\r\n");
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  let svc: any = null;
  let gmailDeliveryEventId: string | null = null;
  let persistenceWarning: string | null = null;
  try {
    const auth = req.headers.get("Authorization");
    if (!auth?.startsWith("Bearer ")) throw Object.assign(new Error("Unauthorized"), { status: 401 });

    const url = Deno.env.get("SUPABASE_URL")!;
    const anon = Deno.env.get("SUPABASE_ANON_KEY")!;
    const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const userClient = createClient(url, anon, { global: { headers: { Authorization: auth } } });
    const token = auth.slice(7);
    const { data: ud, error: ue } = await userClient.auth.getUser(token);
    if (ue || !ud?.user) throw Object.assign(new Error("Unauthorized"), { status: 401 });

    svc = createClient(url, service);
    const body = await req.json();
    const action = String(body?.action || "");
    const allowed = new Set(["list-labels","list-messages","get-message","get-attachment","modify-message","trash-message","untrash-message","send-message"]);
    if (!allowed.has(action)) throw Object.assign(new Error("Invalid action"), { status: 400 });

    const mailboxEmail = String(body?.mailboxEmail || "").trim().toLowerCase();
    if (!mailboxEmail) throw Object.assign(new Error("No Gmail mailbox selected"), { status: 400 });

    const { data: access, error: ae } = await svc.rpc("user_mailbox_access", {
      _user_id: ud.user.id, _mailbox_email: mailboxEmail, _provider: "gmail"
    });
    if (ae || !access) throw Object.assign(new Error("Forbidden: mailbox access denied"), { status: 403 });

    const { data: mb, error: me } = await svc.from("admin_mailboxes")
      .select("id, provider_account_id")
      .eq("user_id", ud.user.id)
      .eq("mailbox_email", mailboxEmail)
      .eq("mailbox_provider", "gmail")
      .eq("status", "active");
    if (me) throw me;
    if (!mb?.length) throw Object.assign(new Error("No active individual mailbox assignment found"), { status: 403 });

    const allowedGoogle = [...new Set((mb || []).flatMap((x: any) => assigned(x.provider_account_id)))];
    const requested = String(body?.googleAccountEmail || "").trim().toLowerCase();
    const { data: tokens, error: te } = await svc.from("gmail_oauth_tokens")
      .select("mailbox_id,google_account_email,is_active,updated_at")
      .eq("email", mailboxEmail)
      .in("mailbox_id", (mb || []).map((x: any) => x.id))
      .eq("is_active", true)
      .order("updated_at", { ascending: false });
    if (te) throw te;

    const assignmentIds = new Set((mb || []).map((x: any) => x.id));
    const usable = (tokens || []).filter((t: any) => assignmentIds.has(t.mailbox_id) && allowedGoogle.includes(String(t.google_account_email || "").toLowerCase()));
    const selectedToken = usable.find((t: any) => !requested || String(t.google_account_email || "").toLowerCase() === requested);
    const googleAccountEmail = requested || String(selectedToken?.google_account_email || "").toLowerCase();
    const googleMailboxId = selectedToken?.mailbox_id;
    if (!googleAccountEmail || !googleMailboxId || !allowedGoogle.includes(googleAccountEmail)) {
      throw Object.assign(new Error("No active authorized Google account is connected to this mailbox"), { status: 403 });
    }

    let data: any;
    const updateMailboxMirror = async (messageId: string, patch: Record<string, unknown>) => {
      const { data: updated, error: mirrorError } = await svc.from("admin_emails").update({
        ...patch, updated_at: new Date().toISOString(),
      }).eq("source", "gmail").eq("external_ref", messageId)
        .eq("account_email", mailboxEmail)
        .select("id").maybeSingle();
      if (mirrorError) persistenceWarning = [persistenceWarning, "Gmail changed the provider message, but its local mailbox record could not be updated: " + mirrorError.message].filter(Boolean).join(" ");
      else if (!updated) persistenceWarning = [persistenceWarning, "Gmail changed the provider message, but no matching local mailbox record was found. Run mailbox sync to repair the mirror."].filter(Boolean).join(" ");
    };
    switch (action) {
      case "list-labels":
        data = (await gmailFetch(svc, mailboxEmail, "/users/me/labels", {}, googleAccountEmail, googleMailboxId)).labels || [];
        break;
      case "list-messages": {
        const max = Math.min(Number(body.maxResults) || 25, 100);
        const p = new URLSearchParams({ maxResults: String(max) });
        if (Array.isArray(body.labelIds)) body.labelIds.forEach((x: string) => p.append("labelIds", x));
        else if (body.labelIds) p.append("labelIds", String(body.labelIds));
        if (body.q) p.set("q", String(body.q));
        if (body.pageToken) p.set("pageToken", String(body.pageToken));
        const list = await gmailFetch(svc, mailboxEmail, `/users/me/messages?${p}`, {}, googleAccountEmail, googleMailboxId);
        const messages = await Promise.all((list.messages || []).map(async (m: any) => {
          const meta = await gmailFetch(svc, mailboxEmail,
            `/users/me/messages/${m.id}?format=metadata&metadataHeaders=From&metadataHeaders=To&metadataHeaders=Cc&metadataHeaders=Bcc&metadataHeaders=Subject&metadataHeaders=Date&metadataHeaders=Auto-Submitted&metadataHeaders=Precedence&metadataHeaders=List-Id`,
            {}, googleAccountEmail, googleMailboxId);
          const h: Record<string,string> = {};
          (meta.payload?.headers || []).forEach((x:any) => h[x.name.toLowerCase()] = x.value);
          const labelIds = meta.labelIds || [];
          if (labelIds.includes("INBOX") && !labelIds.includes("SENT")) {
            await acknowledgeGmailInbound(svc, mailboxEmail, googleAccountEmail, googleMailboxId, meta, h);
          }
          return {
            id: meta.id, threadId: meta.threadId, labelIds,
            snippet: meta.snippet || "", internalDate: meta.internalDate,
            from: h.from || "", to: h.to || "", cc: h.cc || "", bcc: h.bcc || "",
            subject: h.subject || "(No Subject)", date: h.date || "",
            is_unread: (meta.labelIds || []).includes("UNREAD"),
            has_attachments: false,
          };
        }));
        data = { messages, nextPageToken: list.nextPageToken || null, resultSizeEstimate: list.resultSizeEstimate || messages.length };
        break;
      }
      case "get-message":
        if (!body.messageId) throw new Error("messageId required");
        data = parseMessage(await gmailFetch(svc, mailboxEmail, `/users/me/messages/${body.messageId}?format=full`, {}, googleAccountEmail, googleMailboxId));
        break;
      case "get-attachment": {
        if (!body.messageId || !body.attachmentId) throw new Error("messageId and attachmentId required");
        data = await gmailFetch(svc, mailboxEmail, `/users/me/messages/${body.messageId}/attachments/${body.attachmentId}`, {}, googleAccountEmail, googleMailboxId);
        break;
      }
      case "modify-message": {
        if (!body.messageId) throw new Error("messageId required");
        const addLabels = new Set<string>(body.addLabelIds || []);
        const removeLabels = new Set<string>(body.removeLabelIds || []);
        data = await gmailFetch(svc, mailboxEmail, `/users/me/messages/${body.messageId}/modify`,
          { method: "POST", body: JSON.stringify({ addLabelIds: [...addLabels], removeLabelIds: [...removeLabels] }) }, googleAccountEmail, googleMailboxId);
        if (!data?.id) throw new Error("Gmail did not confirm the folder update.");
        const mirrorPatch: Record<string, unknown> = {};
        const allowedFolders = new Set(["inbox", "archive", "spam", "trash"]);
        if (allowedFolders.has(String(body.targetFolder || ""))) {
          mirrorPatch.folder = String(body.targetFolder);
          mirrorPatch.trashed_at = mirrorPatch.folder === "trash" ? new Date().toISOString() : null;
        } else if (addLabels.has("TRASH") || addLabels.has("SPAM") || addLabels.has("INBOX") || removeLabels.has("INBOX") || removeLabels.has("SPAM") || removeLabels.has("TRASH")) {
          mirrorPatch.folder = addLabels.has("TRASH") ? "trash" : addLabels.has("SPAM") ? "spam" : addLabels.has("INBOX") || removeLabels.has("TRASH") ? "inbox" : "archive";
          mirrorPatch.trashed_at = mirrorPatch.folder === "trash" ? new Date().toISOString() : null;
        }
        if (addLabels.has("UNREAD")) mirrorPatch.is_read = false;
        if (removeLabels.has("UNREAD")) mirrorPatch.is_read = true;
        if (addLabels.has("STARRED")) mirrorPatch.is_starred = true;
        if (removeLabels.has("STARRED")) mirrorPatch.is_starred = false;
        if (Object.keys(mirrorPatch).length) await updateMailboxMirror(String(body.messageId), mirrorPatch);
        break;
      }
      case "trash-message":
        if (!body.messageId) throw new Error("messageId required");
        data = await gmailFetch(svc, mailboxEmail, `/users/me/messages/${body.messageId}/trash`, { method: "POST" }, googleAccountEmail, googleMailboxId);
        if (!data?.id) throw new Error("Gmail did not confirm that the message was moved to Trash.");
        await updateMailboxMirror(String(body.messageId), { folder: "trash", trashed_at: new Date().toISOString() });
        break;
      case "untrash-message":
        if (!body.messageId) throw new Error("messageId required");
        data = await gmailFetch(svc, mailboxEmail, `/users/me/messages/${body.messageId}/untrash`, { method: "POST" }, googleAccountEmail, googleMailboxId);
        if (!data?.id) throw new Error("Gmail did not confirm that the message was restored.");
        await updateMailboxMirror(String(body.messageId), { folder: "inbox", trashed_at: null });
        break;
      case "send-message": {
        if (!body.to || !body.subject || !body.html) throw new Error("to, subject, html required");
        const mime = buildMimeMessage({
          from: mailboxEmail,
          to: body.to,
          cc: body.cc,
          bcc: body.bcc,
          subject: body.subject,
          html: body.html,
        });
        const raw = b64UrlEncode(new TextEncoder().encode(mime));
        const deliveryEventKey = `gmail_manual:${ud.user.id}:${crypto.randomUUID()}`;
        const { data: queuedDelivery, error: queueError } = await svc
          .from("email_delivery_events")
          .insert({
            event_key: deliveryEventKey,
            recipient_email: assigned(body.to)[0] || body.to,
            recipient_user_id: null,
            recipient_name: null,
            subject: body.subject,
            provider: "gmail",
            sender_email: mailboxEmail,
            sender_name: mailboxEmail,
            template_key: "manual_email",
            source_function: "gmail-sync",
            source_reference: ud.user.id,
            status: "queued",
            attempt_count: 1,
            retryable: false,
            metadata: {
              sender_id: ud.user.id,
              mailbox: mailboxEmail,
              google_account_email: googleAccountEmail,
              to: body.to,
              cc: body.cc || null,
              bcc: body.bcc || null,
            },
            payload: {},
          })
          .select("id")
          .single();
        if (queueError || !queuedDelivery) throw queueError ?? new Error("Failed to queue Gmail delivery");
        gmailDeliveryEventId = queuedDelivery.id;

        try {
          data = await gmailFetch(svc, mailboxEmail, "/users/me/messages/send",
            { method: "POST", body: JSON.stringify({ raw }) }, googleAccountEmail, googleMailboxId);

          if (!data?.id) throw new Error("Gmail accepted the request without returning a message ID");

          const { error: eventUpdateError } = await svc.from("email_delivery_events").update({
            status: "sent",
            provider_message_id: data.id,
            sent_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
            last_provider_event_type: "gmail.sent",
            metadata: {
              sender_id: ud.user.id, mailbox: mailboxEmail, google_account_email: googleAccountEmail,
              to: body.to, cc: body.cc || null, bcc: body.bcc || null, thread_id: data.threadId || null,
            },
          }).eq("id", gmailDeliveryEventId);
          if (eventUpdateError) persistenceWarning = `Gmail accepted the message, but delivery tracking could not be updated: ${eventUpdateError.message}`;
          gmailDeliveryEventId = null;
        } catch (sendError) {
          const message = sendError instanceof Error ? sendError.message : "Gmail delivery failed";
          await svc.from("email_delivery_events").update({
            status: "failed",
            error_message: message.slice(0, 2000),
            updated_at: new Date().toISOString(),
          }).eq("id", gmailDeliveryEventId);
          gmailDeliveryEventId = null;
          throw sendError;
        }

        if (data?.id) {
          const { error: mailboxRecordError } = await svc.from("admin_emails").upsert({
            from_email: mailboxEmail,
            to_email: body.to,
            subject: body.subject,
            body: stripHtml(body.html).slice(0, 10000),
            html: body.html,
            folder: "sent",
            source: "gmail",
            account_email: mailboxEmail,
            is_read: true,
            external_ref: data.id,
          }, { onConflict: "source,external_ref" });
          if (mailboxRecordError) persistenceWarning = [persistenceWarning, `Gmail sent the message, but the Sent folder record could not be saved: ${mailboxRecordError.message}`].filter(Boolean).join(" ");
        }
        break;
      }
    }

    return new Response(JSON.stringify({ success: true, saved: !persistenceWarning, warning: persistenceWarning, data, mailboxEmail, googleAccountEmail }), {
      status: 200, headers: { ...cors, "Content-Type": "application/json" }
    });
  } catch (e: any) {
    if (gmailDeliveryEventId && svc) {
      const msg = e?.message || String(e);
      await svc.from("email_delivery_events").update({
        status: "failed",
        error_message: String(msg).slice(0, 2000),
        updated_at: new Date().toISOString(),
      }).eq("id", gmailDeliveryEventId);
    }
    const msg = e?.message || String(e);
    return new Response(JSON.stringify({ success: false, error: msg }), {
      status: e?.status || (/Gmail API \[(401|403)\]/.test(msg) ? 403 : 500),
      headers: { ...cors, "Content-Type": "application/json" }
    });
  }
});
