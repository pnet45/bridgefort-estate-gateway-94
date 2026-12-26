import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { gmailFetch, b64UrlEncode, GmailApiRateLimitError, parseMessage, stripHtml } from "../_shared/gmail.ts";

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

async function mapWithConcurrency<T, R>(
  items: T[],
  concurrency: number,
  worker: (item: T) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let nextIndex = 0;
  let failure: unknown = null;
  const workers = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (true) {
      if (failure) return;
      const index = nextIndex++;
      if (index >= items.length) return;
      try {
        results[index] = await worker(items[index]);
      } catch (error) {
        failure = error;
        return;
      }
    }
  });
  await Promise.all(workers);
  if (failure) throw failure;
  return results;
}

async function activeGmailCooldown(svc: any, ownerUserId: string, googleAccountEmail: string) {
  const { data, error } = await svc.rpc("get_gmail_sync_cooldown", {
    p_owner_user_id: ownerUserId,
    p_google_account_email: googleAccountEmail,
  });
  if (error) throw error;
  if (!data) return null;
  const retryAt = new Date(data).toISOString();
  return Date.parse(retryAt) > Date.now() ? retryAt : null;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  let svc: any = null;
  let gmailIdentityScope: { mailboxId: string; googleAccountEmail: string; ownerUserId: string } | null = null;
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

    // Gmail attachments are served only after checking the exact mirrored
    // message row. The owner may fetch them, or a recipient with an explicit
    // owner-created share may fetch that same message's attachment.
    if (action === "get-attachment") {
      const emailId = String(body?.emailId || "").trim();
      const messageId = String(body?.messageId || "").trim();
      const attachmentId = String(body?.attachmentId || "").trim();
      if (!emailId || !messageId || !attachmentId) {
        throw Object.assign(new Error("emailId, messageId and attachmentId are required for private Gmail attachments"), { status: 400 });
      }
      const { data: mirroredEmail, error: mirrorError } = await svc.from("admin_emails")
        .select("id,account_email,external_ref,gmail_owner_user_id,gmail_mailbox_id,gmail_google_account_email")
        .eq("id", emailId).eq("source", "gmail").eq("external_ref", messageId)
        .eq("account_email", mailboxEmail).maybeSingle();
      if (mirrorError) throw mirrorError;
      if (!mirroredEmail || !mirroredEmail.gmail_mailbox_id || !mirroredEmail.gmail_google_account_email) {
        throw Object.assign(new Error("This Gmail message has no verified private account mapping. Re-sync the message before downloading attachments."), { status: 403 });
      }
      const { data: attachmentAuthorization, error: attachmentAuthorizationError } = await svc.rpc(
        "authorize_private_gmail_attachment",
        {
          p_email_id: mirroredEmail.id,
          p_message_id: messageId,
          p_mailbox_email: mailboxEmail,
          p_user_id: ud.user.id,
        },
      );
      if (attachmentAuthorizationError) throw attachmentAuthorizationError;
      const authorizedIdentity = Array.isArray(attachmentAuthorization)
        ? attachmentAuthorization[0]
        : attachmentAuthorization;
      if (!authorizedIdentity?.mailbox_id || !authorizedIdentity?.google_account_email) {
        throw Object.assign(new Error("You do not have permission to access this Gmail attachment, or its Google connection is no longer active"), { status: 403 });
      }
      gmailIdentityScope = {
        mailboxId: authorizedIdentity.mailbox_id,
        googleAccountEmail: authorizedIdentity.google_account_email,
        ownerUserId: mirroredEmail.gmail_owner_user_id,
      };
      const attachmentCooldown = await activeGmailCooldown(
        svc, gmailIdentityScope.ownerUserId, gmailIdentityScope.googleAccountEmail,
      );
      if (attachmentCooldown) {
        return new Response(JSON.stringify({
          success: false, rateLimited: true, retryAt: attachmentCooldown,
          error: "This Google account is syncing or cooling down. Try again after the indicated time.",
        }), { status: 429, headers: { ...cors, "Content-Type": "application/json" } });
      }
      const attachment = await gmailFetch(
        svc, mailboxEmail,
        `/users/me/messages/${encodeURIComponent(messageId)}/attachments/${encodeURIComponent(attachmentId)}`,
        {}, authorizedIdentity.google_account_email, authorizedIdentity.mailbox_id,
      );
      return new Response(JSON.stringify({
        success: true, data: attachment, mailboxEmail,
        googleAccountEmail: mirroredEmail.gmail_google_account_email,
      }), { status: 200, headers: { ...cors, "Content-Type": "application/json" } });
    }

    const { data: access, error: ae } = await svc.rpc("user_mailbox_access", {
      _user_id: ud.user.id, _mailbox_email: mailboxEmail, _provider: "gmail"
    });
    if (ae || !access) throw Object.assign(new Error("Forbidden: mailbox access denied"), { status: 403 });

    const { data: mb, error: me } = await svc.from("admin_mailboxes")
      .select("id")
      .eq("user_id", ud.user.id)
      .eq("mailbox_email", mailboxEmail)
      .eq("mailbox_provider", "gmail")
      .eq("status", "active");
    if (me) throw me;
    if (!mb?.length) throw Object.assign(new Error("No active individual mailbox assignment found"), { status: 403 });

    const requested = String(body?.googleAccountEmail || "").trim().toLowerCase();
    const { data: tokens, error: te } = await svc.from("gmail_oauth_tokens")
      .select("mailbox_id,google_account_email,is_active,updated_at")
      .eq("email", mailboxEmail)
      .in("mailbox_id", (mb || []).map((x: any) => x.id))
      .eq("is_active", true)
      .order("updated_at", { ascending: false });
    if (te) throw te;

    const assignmentIds = new Set((mb || []).map((x: any) => x.id));
    const usable = (tokens || []).filter((t: any) => assignmentIds.has(t.mailbox_id) && Boolean(t.google_account_email));
    const selectedToken = usable.find((t: any) => !requested || String(t.google_account_email || "").toLowerCase() === requested);
    const googleAccountEmail = String(selectedToken?.google_account_email || "").toLowerCase();
    const googleMailboxId = selectedToken?.mailbox_id;
    if (!googleAccountEmail || !googleMailboxId) {
      throw Object.assign(new Error("No active Google account is connected to your mailbox assignment"), { status: 403 });
    }
    gmailIdentityScope = {
      mailboxId: googleMailboxId,
      googleAccountEmail,
      ownerUserId: ud.user.id,
    };
    const accountCooldown = await activeGmailCooldown(svc, ud.user.id, googleAccountEmail);
    if (accountCooldown) {
      return new Response(JSON.stringify({
        success: false, rateLimited: true, retryAt: accountCooldown,
        error: "This Google account is syncing or cooling down. Try again after the indicated time.",
      }), { status: 429, headers: { ...cors, "Content-Type": "application/json" } });
    }

    let data: any;
    const updateMailboxMirror = async (messageId: string, patch: Record<string, unknown>) => {
      const { data: updated, error: mirrorError } = await svc.from("admin_emails").update({
        ...patch, updated_at: new Date().toISOString(),
      }).eq("source", "gmail").eq("external_ref", messageId)
        .eq("account_email", mailboxEmail)
        .eq("gmail_google_account_email", googleAccountEmail)
        .eq("gmail_owner_user_id", ud.user.id)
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
        const messages = await mapWithConcurrency((list.messages || []) as any[], 6, async (m: any) => {
          const meta = await gmailFetch(svc, mailboxEmail,
            `/users/me/messages/${m.id}?format=metadata&metadataHeaders=From&metadataHeaders=To&metadataHeaders=Cc&metadataHeaders=Bcc&metadataHeaders=Subject&metadataHeaders=Date`,
            {}, googleAccountEmail, googleMailboxId);
          const h: Record<string,string> = {};
          (meta.payload?.headers || []).forEach((x:any) => h[x.name.toLowerCase()] = x.value);
          return {
            id: meta.id, threadId: meta.threadId, labelIds: meta.labelIds || [],
            snippet: meta.snippet || "", internalDate: meta.internalDate,
            from: h.from || "", to: h.to || "", cc: h.cc || "", bcc: h.bcc || "",
            subject: h.subject || "(No Subject)", date: h.date || "",
            is_unread: (meta.labelIds || []).includes("UNREAD"),
            has_attachments: false,
          };
        });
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
            gmail_owner_user_id: ud.user.id,
            gmail_mailbox_id: googleMailboxId,
            gmail_google_account_email: googleAccountEmail,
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
            gmail_owner_user_id: ud.user.id,
            gmail_mailbox_id: googleMailboxId,
            gmail_google_account_email: googleAccountEmail,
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
            gmail_owner_user_id: ud.user.id,
            gmail_mailbox_id: googleMailboxId,
            gmail_google_account_email: googleAccountEmail,
            is_read: true,
            external_ref: data.id,
          }, { onConflict: "source,external_ref,gmail_scope" });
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
    if (e instanceof GmailApiRateLimitError && svc && gmailIdentityScope) {
      const { data: retryAt, error: cooldownError } = await svc.rpc("record_gmail_sync_rate_limit", {
        p_mailbox_id: gmailIdentityScope.mailboxId,
        p_google_account_email: gmailIdentityScope.googleAccountEmail,
        p_owner_user_id: gmailIdentityScope.ownerUserId,
        p_retry_after: e.retryAt,
      });
      if (cooldownError) console.error("Failed to persist Gmail API cooldown");
      return new Response(JSON.stringify({
        success: false, rateLimited: true, retryAt: retryAt || e.retryAt,
        error: "Google is rate-limiting this account. Sync and mailbox actions are paused until the retry time.",
      }), { status: 429, headers: { ...cors, "Content-Type": "application/json" } });
    }
    const msg = e?.message || String(e);
    return new Response(JSON.stringify({ success: false, error: msg }), {
      status: e?.status || (/Gmail API \[(401|403)\]/.test(msg) ? 403 : 500),
      headers: { ...cors, "Content-Type": "application/json" }
    });
  }
});
