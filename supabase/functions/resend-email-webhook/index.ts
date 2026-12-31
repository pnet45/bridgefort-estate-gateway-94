import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.0";
import { readBodyWithLimit } from "../_shared/webhookSecurity.ts";
import { collectResendAddresses, matchAssignedResendMailbox, shouldSkipAutomatedReply } from "../_shared/resend-recipient.ts";
import { bridgefortEmail } from "../_shared/email-template.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "content-type, svix-id, svix-timestamp, svix-signature",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { "Content-Type": "application/json", ...corsHeaders },
});

function timingSafeEqual(a: Uint8Array, b: Uint8Array) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

function base64ToBytes(value: string) {
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
  const padded = normalized + "=".repeat((4 - (normalized.length % 4)) % 4);
  const binary = atob(padded);
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

async function verifyResendWebhook(payload: string, headers: Headers, secret: string) {
  const id = headers.get("svix-id");
  const timestamp = headers.get("svix-timestamp");
  const signature = headers.get("svix-signature");
  if (!id || !timestamp || !signature) return false;
  const timestampSeconds = Number(timestamp);
  if (!Number.isFinite(timestampSeconds) || Math.abs(Date.now() / 1000 - timestampSeconds) > 300) return false;

  const secretBytes = base64ToBytes(secret.replace(/^whsec_/, ""));
  const signedContent = new TextEncoder().encode(`${id}.${timestamp}.${payload}`);
  const key = await crypto.subtle.importKey("raw", secretBytes, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const digest = new Uint8Array(await crypto.subtle.sign("HMAC", key, signedContent));
  const expected = btoa(String.fromCharCode(...digest));

  return signature.split(" ").some((item) => {
    const [version, value] = item.split(",", 2);
    return version === "v1" && value
      ? timingSafeEqual(new TextEncoder().encode(value), new TextEncoder().encode(expected))
      : false;
  });
}

const asList = (value: unknown): string[] => Array.isArray(value) ? value.map((item) => String(item || '').trim()).filter(Boolean) : typeof value === 'string' ? value.split(/[,;]+/).map((item) => item.trim()).filter(Boolean) : [];
const htmlToText = (value: string) => value.replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ').replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ').replace(/<br\s*\/?\s*>/gi, '\n').replace(/<\/(p|div|li|h[1-6])>/gi, '\n').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/gi, ' ').replace(/&amp;/gi, '&').replace(/&lt;/gi, '<').replace(/&gt;/gi, '>').replace(/&quot;/gi, '"').replace(/&#39;/gi, "'").replace(/[ \t]+/g, ' ').trim();
const parseAddress = (value: string) => {
  const match = value.match(/^\s*(.*?)\s*<([^<>]+)>\s*$/);
  return { name: match?.[1]?.replace(/^["']|["']$/g, '').trim() || null, email: (match?.[2] || value).trim().toLowerCase() };
};

function statusForEvent(type: string) {
  switch (type) {
    case "email.sent": return "sent";
    case "email.delivered": return "delivered";
    case "email.delivery_delayed": return "delayed";
    case "email.bounced": return "bounced";
    case "email.complained": return "complained";
    case "email.opened": return "opened";
    case "email.clicked": return "clicked";
    case "email.failed": return "failed";
    case "email.suppressed": return "suppressed";
    case "email.scheduled": return "queued";
    default: return null;
  }
}

serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const webhookSecret = Deno.env.get("RESEND_WEBHOOK_SECRET");
  if (!webhookSecret) return json({ error: "Webhook secret is not configured" }, 503);

  let rawBody: string;
  try {
    rawBody = await readBodyWithLimit(req);
  } catch (error) {
    const tooLarge = error instanceof Error && error.message === "Webhook payload too large";
    return json({ error: tooLarge ? "Webhook payload too large" : "Unable to read webhook payload" }, tooLarge ? 413 : 400);
  }
  if (!(await verifyResendWebhook(rawBody, req.headers, webhookSecret))) {
    return json({ error: "Invalid webhook signature" }, 401);
  }

  try {
    const event = JSON.parse(rawBody);
    const eventType = String(event?.type || "");
    const eventData = event?.data ?? {};
    const providerEventId = req.headers.get("svix-id") || `${eventType}:${event?.created_at || ""}:${eventData?.email_id || ""}`;
    const providerMessageId = eventData?.email_id ? String(eventData.email_id) : null;
    if (!eventType) return json({ error: "Missing event type" }, 400);

    const supabase = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

    const { data: inserted, error: insertError } = await supabase
      .from("email_delivery_webhook_events")
      .insert({
        provider: "resend",
        provider_event_id: providerEventId,
        event_type: eventType,
        provider_message_id: providerMessageId,
        payload: event,
      })
      .select("id")
      .maybeSingle();

    let webhookEventId = inserted?.id || null;
    if (insertError?.code === "23505") {
      const { data: existingEvent, error: existingError } = await supabase
        .from("email_delivery_webhook_events")
        .select("id,processed_at")
        .eq("provider", "resend")
        .eq("provider_event_id", providerEventId)
        .maybeSingle();
      if (existingError) throw existingError;
      if (existingEvent?.processed_at) return json({ received: true, duplicate: true, processed: true });
      webhookEventId = existingEvent?.id || null;
    } else if (insertError) {
      throw insertError;
    }
    if (!webhookEventId) throw new Error("Webhook event could not be recorded for processing.");

    const status = statusForEvent(eventType);
    let processingError: string | null = null;

    if (eventType === "email.received") {
      const resendApiKey = Deno.env.get("RESEND_API_KEY");
      if (!providerMessageId || !resendApiKey) throw new Error("Inbound email ID or Resend API key is missing.");
      const receiveUrl = "https://api.resend.com/emails/receiving/" + encodeURIComponent(providerMessageId);
      const receiveResponse = await fetch(receiveUrl, { headers: { Authorization: "Bearer " + resendApiKey } });
      if (!receiveResponse.ok) throw new Error("Resend receiving API failed (" + receiveResponse.status + "): " + (await receiveResponse.text()).slice(0, 500));
      const received = await receiveResponse.json();
      const sender = parseAddress(String(received?.headers?.from || received?.from || eventData?.from || ""));
      const recipients = collectResendAddresses(
        received?.received_for,
        received?.to,
        eventData?.received_for,
        eventData?.to,
      );
      // Resend is the inbound transport. Match the exact active mailbox
      // address regardless of whether that mailbox is connected through Gmail
      // or Resend; the recipient-scoped RLS policy enforces user access.
      const { data: assignedMailboxes, error: mailboxLookupError } = await supabase.from("admin_mailboxes")
        .select("mailbox_email").eq("status", "active");
      if (mailboxLookupError) throw mailboxLookupError;
      const accountEmail = matchAssignedResendMailbox(
        recipients,
        (assignedMailboxes || []).map((row: any) => String(row.mailbox_email || "")),
      ) || "";
      if (!sender.email || !accountEmail) {
        throw new Error("Inbound email does not target an active assigned mailbox.");
      }
      const html = typeof received?.html === "string" ? received.html : "";
      const textBody = typeof received?.text === "string" && received.text.trim() ? received.text : htmlToText(html);
      const { error: inboxError } = await supabase.from("admin_emails").upsert({
        from_email: sender.email,
        from_name: sender.name,
        to_email: accountEmail,
        subject: String(received?.subject || eventData?.subject || "(No Subject)"),
        body: textBody,
        html: html || null,
        folder: "inbox",
        source: "resend",
        account_email: accountEmail,
        is_read: false,
        external_ref: providerMessageId,
        attachments: Array.isArray(received?.attachments) ? received.attachments : [],
        created_at: received?.created_at || event?.created_at || new Date().toISOString(),
        updated_at: new Date().toISOString(),
      }, { onConflict: "source,external_ref,gmail_scope" });
      if (inboxError) throw new Error("Inbound email could not be saved to the mailbox: " + inboxError.message);

      const { data: existingDelivery, error: deliveryLookupError } = await supabase.from("email_delivery_events")
        .select("id,metadata").eq("provider", "resend").eq("provider_message_id", providerMessageId)
        .order("created_at", { ascending: false }).limit(1).maybeSingle();
      if (deliveryLookupError) throw deliveryLookupError;
      const metadata = {
        ...(existingDelivery?.metadata || {}),
        cc: asList(received?.cc || eventData?.cc),
        bcc: asList(received?.bcc || eventData?.bcc),
        thread_id: received?.headers?.["in-reply-to"] || received?.headers?.["references"] || null,
        direction: "inbound",
        account_email: accountEmail,
      };
      const deliveryRecord = {
        event_key: "resend_inbound:" + providerMessageId,
        recipient_email: accountEmail,
        recipient_user_id: null,
        recipient_name: null,
        subject: String(received?.subject || eventData?.subject || "(No Subject)"),
        provider: "resend",
        sender_email: sender.email,
        sender_name: sender.name,
        template_key: "inbound_email",
        source_function: "resend-email-webhook",
        source_reference: providerMessageId,
        status: "received",
        attempt_count: 1,
        retryable: false,
        provider_message_id: providerMessageId,
        metadata,
        payload: { event_type: "email.received" },
        created_at: received?.created_at || event?.created_at || new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };
      if (existingDelivery?.id) {
        const { event_key: _eventKey, ...deliveryUpdate } = deliveryRecord;
        const { error: deliveryUpdateError } = await supabase.from("email_delivery_events")
          .update(deliveryUpdate)
          .eq("id", existingDelivery.id);
        if (deliveryUpdateError) throw deliveryUpdateError;
      } else {
        const { error: deliveryInsertError } = await supabase.from("email_delivery_events").upsert(deliveryRecord, { onConflict: "event_key" });
        if (deliveryInsertError) throw deliveryInsertError;
      }

      // Acknowledge inbound mail only after it has been durably saved. Resend's
      // idempotency key prevents webhook retries from sending duplicate replies.
      // Replies originate from the exact active departmental mailbox and route
      // replies back to that mailbox. Automated senders and self-mail are skipped.
      const inboundHeaders = received?.headers && typeof received.headers === "object" ? received.headers : {};
      const getInboundHeader = (name: string) => Object.entries(inboundHeaders)
        .find(([key]) => key.toLowerCase() === name.toLowerCase())?.[1] || "";
      const autoSubmitted = String(getInboundHeader("auto-submitted")).toLowerCase();
      const bridgefortAutoReply = String(getInboundHeader("x-bridgefort-auto-reply")).toLowerCase();
      const senderLocalPart = sender.email.split("@")[0] || "";
      const looksAutomated = /^(no[-_.]?reply|do[-_.]?not[-_.]?reply|mailer[-_.]?daemon|postmaster|bounce|notifications?)$/i.test(senderLocalPart);
      const isAutomatedMessage = (autoSubmitted !== "" && autoSubmitted !== "no") || bridgefortAutoReply.length > 0;
      const isSelfMessage = sender.email === accountEmail.toLowerCase();
      // Fail closed: departmental acknowledgements are OFF unless an administrator
      // explicitly sets DEPARTMENT_AUTO_REPLY_ENABLED=true in Supabase secrets.
      const autoReplyEnabled = Deno.env.get("DEPARTMENT_AUTO_REPLY_ENABLED") === "true";
      if (autoReplyEnabled && !shouldSkipAutomatedReply({ sender: sender.email, mailboxAddresses: [accountEmail], headers: inboundHeaders, subject: String(received?.subject || eventData?.subject || "") })) {
        const acknowledgementText = "Thank you for contacting Bridgefort Homes Development Ltd. We have received your email and our team is currently reviewing your message. We will get back to you within the next 24 hours.\n\nKind regards,\nBridgefort Homes Development Ltd";
        const acknowledgementHtml = bridgefortEmail("<p>Thank you for contacting <strong>Bridgefort Homes Development Ltd.</strong></p><p>We have received your email and our team is currently reviewing your message. We will get back to you within the next 24 hours.</p><p>Kind regards,<br><strong>Bridgefort Homes Development Ltd.</strong></p>", { preheader: "We have received your message", ctaLabel: "Explore Our Properties" });
        try {
          const acknowledgement = await fetch("https://api.resend.com/emails", {
            method: "POST",
            headers: {
              "Authorization": "Bearer " + resendApiKey,
              "Content-Type": "application/json",
              "Idempotency-Key": "bridgefort-inbound-ack-" + providerMessageId,
            },
            body: JSON.stringify({
              from: "Bridgefort Homes Development Ltd <" + accountEmail + ">",
              to: [sender.email],
              reply_to: accountEmail,
              subject: "We have received your message",
              text: acknowledgementText,
              html: acknowledgementHtml,
              headers: {
                "X-Bridgefort-Auto-Reply": "departmental-inbound-acknowledgement",
                "Auto-Submitted": "auto-replied",
                "X-Auto-Response-Suppress": "All",
              },
            }),
          });
          if (!acknowledgement.ok) {
            console.warn("Departmental auto-acknowledgement was not sent:", acknowledgement.status, (await acknowledgement.text()).slice(0, 400));
          }
        } catch (acknowledgementError) {
          // Acknowledgement failure must never prevent the original message
          // from being retained in the department's mailbox.
          console.warn("Departmental auto-acknowledgement failed:", acknowledgementError);
        }
      }
    }

    if (providerMessageId && status && eventType !== "email.received") {
      const update: Record<string, unknown> = {
        status,
        last_provider_event_type: eventType,
        updated_at: new Date().toISOString(),
      };
      const eventAt = event?.created_at || new Date().toISOString();

      if (eventType === "email.delivered") update.delivered_at = eventAt;
      if (eventType === "email.delivery_delayed") update.delayed_at = eventAt;
      if (eventType === "email.bounced") {
        update.bounced_at = eventAt;
        update.retryable = false;
        update.error_message = eventData?.bounce?.message || "Email bounced";
      }
      if (eventType === "email.complained") {
        update.complained_at = eventAt;
        update.retryable = false;
        update.error_message = "Recipient complained about the email";
      }
      if (eventType === "email.opened") update.opened_at = eventAt;
      if (eventType === "email.clicked") update.clicked_at = eventAt;
      if (eventType === "email.failed") {
        update.retryable = true;
        update.error_message = eventData?.failed?.message || "Provider reported email failure";
      }

      const { data: updatedDeliveries, error: updateError } = await supabase
        .from("email_delivery_events")
        .update(update)
        .eq("provider", "resend")
        .eq("provider_message_id", providerMessageId)
        .select("id");

      if (updateError) processingError = updateError.message;
      else if (!updatedDeliveries?.length) processingError = "No tracked Resend delivery matched provider message " + providerMessageId + ".";
    }

    const { error: processedError } = await supabase
      .from("email_delivery_webhook_events")
      .update({ processed_at: processingError ? null : new Date().toISOString(), processing_error: processingError })
      .eq("id", webhookEventId);
    if (processedError) throw processedError;

    if (processingError) return json({ received: true, processed: false, error: processingError }, 500);
    return json({ received: true, processed: !processingError, warning: processingError || undefined, stored: eventType === "email.received" });
  } catch (error) {
    console.error("Resend webhook handler error:", error);
    return json({ error: error instanceof Error ? error.message : "Webhook processing failed" }, 500);
  }
});
