import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { gmailFetch, b64UrlEncode, requireEnv } from "../_shared/gmail.ts";
import { isMissingGmailMessageError, uniqueGmailAutoAckAccounts } from "../_shared/gmail-auto-ack.ts";
import { bridgefortEmail } from "../_shared/email-template.ts";

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const getHeader = (headers: any[], name: string) => String(headers.find((h) => String(h.name || "").toLowerCase() === name.toLowerCase())?.value || "");
const address = (value: string) => (value.match(/<([^<>\s]+@[^<>\s]+)>/)?.[1] || value.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i)?.[0] || "").toLowerCase();
const addresses = (value: string) => (value.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi) || []).map((item) => item.toLowerCase());
const safe = (value: string) => value.replace(/[\r\n]+/g, " ").trim();
const encodeSubject = (value: string) => /^[\x20-\x7E]*$/.test(value) ? value : `=?UTF-8?B?${btoa(unescape(encodeURIComponent(value)))}?=`;

function skipMessage(message: any, sender: string, mailbox: string, google: string) {
  const labels = message.labelIds || [];
  if (labels.some((x: string) => ["SENT", "DRAFT", "SPAM", "TRASH"].includes(x))) return true;
  if (!sender || sender === mailbox || sender === google) return true;
  if (/^(no[-_.]?reply|do[-_.]?not[-_.]?reply|mailer-daemon|postmaster)([+@._-]|$)/i.test(sender.split("@")[0])) return true;
  const h = message.payload?.headers || [];
  const deliveredTo = ["To", "Cc", "Delivered-To", "X-Original-To", "Envelope-To"].flatMap((name) => addresses(getHeader(h, name)));
  if (!deliveredTo.includes(mailbox) && !deliveredTo.includes(google)) return true;
  const auto = getHeader(h, "Auto-Submitted").toLowerCase();
  if (auto && auto !== "no") return true;
  if (["bulk", "list", "junk"].includes(getHeader(h, "Precedence").toLowerCase())) return true;
  if (getHeader(h, "List-Id") || getHeader(h, "List-Unsubscribe")) return true;
  return false;
}

function replyRaw(message: any, sourceMessageId: string, config: { subject?: string; body?: string }) {
  const h = message.payload?.headers || [];
  const to = address(getHeader(h, "Reply-To") || getHeader(h, "From"));
  if (!to) throw new Error("No valid reply address");
  const originalSubject = safe(getHeader(h, "Subject") || "(No Subject)");
  const configuredSubject = safe(String(config.subject || "We have received your message"));\n  const subject = encodeSubject(configuredSubject || (/^re:/i.test(originalSubject) ? originalSubject : `Re: ${originalSubject}`));
  const messageId = safe(getHeader(h, "Message-ID"));
  const references = safe(getHeader(h, "References"));
  const body = String(config.body || "Thank you for contacting Bridgefort Homes Development Ltd.\\n\\nWe appreciate your message and confirm that it has been received. Our team is currently reviewing your enquiry and will get back to you within 24 hours.\\n\\nKind regards,\\nBridgefort Homes Development Ltd").replace(/\\r\\n?/g, "\\n");
  const escapedHtml = body.split("\\n").map((line) => line.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")).join("<br>");
  const htmlBody = bridgefortEmail(
    `<div style="margin:0;line-height:1.7">${escapedHtml}</div>`,
    { preheader: configuredSubject, ctaLabel: "Explore Our Properties" },
  );
  const boundary = "bridgefort-auto-ack-" + safe(sourceMessageId).replace(/[^a-zA-Z0-9_-]/g, "");
  const mime = [
    `To: ${to}`, `Subject: ${subject}`,
    ...(messageId ? [`In-Reply-To: ${messageId}`, `References: ${[references, messageId].filter(Boolean).join(" ")}`] : []),
    `X-Bridgefort-Auto-Ack-ID: ${safe(sourceMessageId)}`,
    "MIME-Version: 1.0",
    `Content-Type: multipart/alternative; boundary="${boundary}"`,
    "",
    `--${boundary}`,
    "Content-Type: text/plain; charset=UTF-8",
    "Content-Transfer-Encoding: 8bit",
    "",
    body,
    `--${boundary}`,
    "Content-Type: text/html; charset=UTF-8",
    "Content-Transfer-Encoding: 8bit",
    "",
    htmlBody,
    `--${boundary}--`,
  ].join("\r\n");
  return { raw: b64UrlEncode(new TextEncoder().encode(mime)), threadId: message.threadId };
}
async function processMailbox(svc: any, token: any) {
  const { data: mailbox, error: mailboxError } = await svc.from("admin_mailboxes")
    .select("id,mailbox_email,status").eq("id", token.mailbox_id).eq("status", "active").maybeSingle();
  if (mailboxError) throw mailboxError;
  if (!mailbox) return { sent: 0, skipped: 0, errors: 0 };
  const email = String(token.email || mailbox.mailbox_email).toLowerCase();
  const google = String(token.google_account_email || "").toLowerCase();
  const scopes = token.gmail_granted_scopes || [];
  if (!scopes.includes("https://www.googleapis.com/auth/gmail.modify") || !scopes.includes("https://www.googleapis.com/auth/gmail.send")) {
    await svc.from("gmail_oauth_tokens").update({ gmail_auto_ack_last_error: "Reconnect Gmail and grant the Gmail send permission." }).eq("id", token.id);
    return { sent: 0, skipped: 0, errors: 1 };
  }
  const cursor = token.gmail_history_cursor;
  if (!cursor) {
    const profile = await gmailFetch(svc, email, "/users/me/profile", {}, google, token.mailbox_id);
    await svc.from("gmail_oauth_tokens").update({ gmail_history_cursor: String(profile.historyId), gmail_auto_ack_last_error: null }).eq("id", token.id);
    return { sent: 0, skipped: 0, errors: 0 };
  }

  let pageToken: string | undefined;
  let latestHistoryId = String(cursor);
  let sent = 0, skipped = 0, errors = 0;
  do {
    const params = new URLSearchParams({ startHistoryId: String(cursor), historyTypes: "messageAdded", maxResults: "100" });
    if (pageToken) params.set("pageToken", pageToken);
    let history: any;
    try {
      history = await gmailFetch(svc, email, `/users/me/history?${params.toString()}`, {}, google, token.mailbox_id);
    } catch (e) {
      if (/Gmail API \[404\]/.test(String((e as Error).message))) {
        await svc.from("gmail_oauth_tokens").update({ gmail_auto_ack_enabled: false, gmail_auto_ack_last_error: "Gmail history checkpoint expired. Reconnect and enable acknowledgements again." }).eq("id", token.id);
        return { sent, skipped, errors: errors + 1 };
      }
      throw e;
    }
    latestHistoryId = String(history.historyId || latestHistoryId);
    const ids = [...new Set((history.history || []).flatMap((row: any) => (row.messagesAdded || []).map((entry: any) => entry.message?.id).filter(Boolean)))] as string[];
    for (const messageId of ids) {
      let eventId: string | null = null;
      try {
        const claim = await svc.rpc("claim_gmail_auto_ack_event", { _mailbox_id: token.mailbox_id, _gmail_message_id: messageId });
        if (claim.error) throw claim.error;
        eventId = claim.data;
        if (!eventId) continue;
        let message: any;
        try {
          message = await gmailFetch(svc, email, `/users/me/messages/${encodeURIComponent(messageId)}?format=full`, {}, google, token.mailbox_id);
        } catch (messageError) {
          // Gmail history can contain an ID for a message that was deleted
          // before the worker fetched it. It is permanently unavailable, not
          // a transient send failure; mark it terminal so the cursor can move.
          if (!isMissingGmailMessageError(messageError)) throw messageError;
          const { error: skipError } = await svc.from("gmail_auto_ack_events").update({
            status: "skipped",
            last_error: "Original Gmail message no longer exists (404); acknowledgement skipped.",
            lease_expires_at: null,
            updated_at: new Date().toISOString(),
          }).eq("id", eventId);
          if (skipError) throw skipError;
          skipped++;
          continue;
        }
        const headers = message.payload?.headers || [];
        const sender = address(getHeader(headers, "From"));
        if (skipMessage(message, sender, email, google)) {
          await svc.from("gmail_auto_ack_events").update({ status: "skipped", lease_expires_at: null, updated_at: new Date().toISOString() }).eq("id", eventId);
          skipped++;
          continue;
        }
        if (message.threadId) {
          const thread = await gmailFetch(svc, email, `/users/me/threads/${encodeURIComponent(message.threadId)}?format=metadata&metadataHeaders=X-Bridgefort-Auto-Ack-ID`, {}, google, token.mailbox_id);
          const alreadySent = (thread.messages || []).find((item: any) =>
            getHeader(item.payload?.headers || [], "X-Bridgefort-Auto-Ack-ID") === messageId
          );
          if (alreadySent) {
            await svc.from("gmail_auto_ack_events").update({
              status: "sent", provider_message_id: alreadySent.id || null,
              sent_at: new Date().toISOString(), lease_expires_at: null, updated_at: new Date().toISOString(),
            }).eq("id", eventId);
            sent++;
            continue;
          }
        }
        const reply = replyRaw(message, messageId, { subject: token.gmail_auto_ack_subject, body: token.gmail_auto_ack_body });
        const result = await gmailFetch(svc, email, "/users/me/messages/send", { method: "POST", body: JSON.stringify(reply) }, google, token.mailbox_id);
        await svc.from("gmail_auto_ack_events").update({ status: "sent", provider_message_id: result.id || null, sent_at: new Date().toISOString(), lease_expires_at: null, updated_at: new Date().toISOString() }).eq("id", eventId);
        sent++;
      } catch (e) {
        errors++;
        const detail = String((e as Error)?.message || e).slice(0, 1000);
        if (eventId) await svc.from("gmail_auto_ack_events").update({ status: "failed", last_error: detail, lease_expires_at: null, updated_at: new Date().toISOString() }).eq("id", eventId);
        console.error("Gmail auto-ack message failed", { messageId, detail });
      }
    }
    pageToken = history.nextPageToken || undefined;
  } while (pageToken);

  await svc.from("gmail_oauth_tokens").update(errors === 0
    ? { gmail_history_cursor: latestHistoryId, gmail_auto_ack_last_error: null }
    : { gmail_auto_ack_last_error: `${errors} message(s) could not be acknowledged; retry pending.` }
  ).eq("id", token.id);
  return { sent, skipped, errors };
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  try {
    const svc = createClient(requireEnv("SUPABASE_URL"), requireEnv("SUPABASE_SERVICE_ROLE_KEY"));
    const cronToken = req.headers.get("x-bridgefort-cron-token")?.trim();
    if (!cronToken) return json({ error: "Unauthorized" }, 401);
    const { data: secret, error: secretError } = await svc.from("automation_secrets")
      .select("secret_hash").eq("secret_name", "inactive_account_reminders").eq("is_active", true).maybeSingle();
    if (secretError || !secret?.secret_hash) return json({ error: "Cron authorization is unavailable" }, 503);
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(cronToken));
    const tokenHash = Array.from(new Uint8Array(digest)).map((byte) => byte.toString(16).padStart(2, "0")).join("");
    if (tokenHash !== secret.secret_hash) return json({ error: "Unauthorized" }, 401);
    const { data: tokens, error } = await svc.from("gmail_oauth_tokens")
      .select("id,email,mailbox_id,google_account_email,gmail_granted_scopes,gmail_history_cursor,gmail_auto_ack_subject,gmail_auto_ack_body")
      .eq("is_active", true).eq("gmail_auto_ack_enabled", true).not("mailbox_id", "is", null)
      .order("updated_at", { ascending: true }).limit(50);
    if (error) throw error;
    const totals = { mailboxes: 0, sent: 0, skipped: 0, errors: 0 };
    // Gmail history is shared by aliases authenticated to the same Google account.
    // Process that history once, otherwise each alias can reply to the same message.
    const uniqueTokens = uniqueGmailAutoAckAccounts(tokens || []);
    for (const token of uniqueTokens) {
      totals.mailboxes++;
      try {
        const result = await processMailbox(svc, token);
        totals.sent += result.sent; totals.skipped += result.skipped; totals.errors += result.errors;
      } catch (e) {
        totals.errors++;
        await svc.from("gmail_oauth_tokens").update({ gmail_auto_ack_last_error: String((e as Error)?.message || e).slice(0, 1000) }).eq("id", token.id);
      }
    }
    return json({ success: totals.errors === 0, ...totals });
  } catch (e) {
    console.error("Gmail auto-ack worker failed", e);
    return json({ error: "Gmail acknowledgement processing failed" }, 500);
  }
});
