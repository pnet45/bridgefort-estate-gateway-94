import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { gmailFetch, getValidAccessToken, GmailApiRateLimitError, GmailReauthorizationRequired, parseMessage, gmailLabelsToFolder, extractEmailAddress } from "../_shared/gmail.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const SYNC_SOURCES = [
  { name: "INBOX", path: (max: number) => `/users/me/messages?maxResults=${max}&labelIds=INBOX` },
  { name: "SENT", path: (max: number) => `/users/me/messages?maxResults=${max}&labelIds=SENT` },
  { name: "DRAFT", path: (max: number) => `/users/me/messages?maxResults=${max}&labelIds=DRAFT` },
  { name: "TRASH", path: (max: number) => `/users/me/messages?maxResults=${max}&labelIds=TRASH&includeSpamTrash=true` },
  { name: "SPAM", path: (max: number) => `/users/me/messages?maxResults=${max}&labelIds=SPAM&includeSpamTrash=true` },
  // Gmail does not have an ARCHIVE system label. Archived mail is simply a
  // message that has none of INBOX/SENT/DRAFT/TRASH/SPAM, so use Gmail's
  // search syntax to retrieve it explicitly.
  { name: "ARCHIVE", path: (max: number) => `/users/me/messages?maxResults=${max}&q=${encodeURIComponent("-in:inbox -in:sent -in:drafts -in:trash -in:spam")}` },
];

async function mapWithConcurrency<T>(
  items: T[],
  concurrency: number,
  worker: (item: T) => Promise<void>,
) {
  let nextIndex = 0;
  const workers = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (true) {
      const index = nextIndex++;
      if (index >= items.length) return;
      await worker(items[index]);
    }
  });
  await Promise.all(workers);
}

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  let svc: any = null;
  let syncLockAcquired = false;
  let syncLockScope: { mailboxId: string; googleAccountEmail: string; ownerUserId: string } | null = null;

  try {
    const authHeader = req.headers.get("Authorization") || "";
    const cronKey = req.headers.get("x-bridgefort-cron-key") || "";
    if (!authHeader.startsWith("Bearer ") && !cronKey) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const token = authHeader.startsWith("Bearer ") ? authHeader.replace("Bearer ", "") : "";
    svc = createClient(supabaseUrl, serviceKey);
    const body = await req.json().catch(() => ({}));
    const maxPerLabel = Math.min(Number(body?.maxPerLabel) || 25, 100);
    // Cron requests use the project's publishable key for gateway routing
    // and a private Vault token checked by a service-role-only RPC. Do not put
    // the opaque cron token in Authorization, where the gateway may parse it
    // as a JWT even when verify_jwt is disabled.
    let isTrustedMachineCaller = token === serviceKey;
    if (cronKey) {
      const { data: cronTokenValid, error: cronTokenError } = await svc.rpc(
        "is_valid_gmail_sync_cron_token",
        { p_token: cronKey },
      );
      if (cronTokenError) throw cronTokenError;
      isTrustedMachineCaller = isTrustedMachineCaller || cronTokenValid === true;
    }
    let mailboxEmail: string | undefined = body?.mailboxEmail;

    let googleAccountEmail: string | undefined;
    let googleMailboxId: string | undefined;
    let gmailOwnerUserId: string | undefined;
    if (!isTrustedMachineCaller) {
      const authed = createClient(supabaseUrl, anonKey, { global: { headers: { Authorization: authHeader } } });
      const { data: userData, error: userError } = await authed.auth.getUser(token);
      if (userError || !userData?.user) return new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } });
      gmailOwnerUserId = userData.user.id;

      const { data: isAdmin } = await svc.rpc("has_role", { _user_id: userData.user.id, _role: "admin" });
      if (!isAdmin) return new Response(JSON.stringify({ error: "Forbidden" }), { status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" } });

      if (!mailboxEmail) {
        const { data: connectedGmail } = await svc.from("gmail_oauth_tokens").select("email").eq("connected_by", userData.user.id).order("created_at", { ascending: false }).limit(1).maybeSingle();
        mailboxEmail = connectedGmail?.email;
      }
      if (!mailboxEmail) return new Response(JSON.stringify({ error: "mailboxEmail is required" }), { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } });

      const { data: isAuthorizedMailbox, error: mailboxError } = await svc.rpc("user_mailbox_access", { _user_id: userData.user.id, _mailbox_email: mailboxEmail, _provider: "gmail" });
      if (mailboxError || !isAuthorizedMailbox) return new Response(JSON.stringify({ error: "Forbidden: mailbox access denied" }), { status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" } });

      const { data: assignments, error: assignmentError } = await svc.from("admin_mailboxes")
        .select("id")
        .eq("user_id", userData.user.id)
        .eq("mailbox_email", mailboxEmail.trim().toLowerCase())
        .eq("mailbox_provider", "gmail")
        .eq("status", "active");
      if (assignmentError) throw assignmentError;
      const assignmentIds = (assignments || []).map((row: any) => row.id);
      if (!assignmentIds.length) return new Response(JSON.stringify({ error: "No active individual mailbox assignment is configured" }), { status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" } });

      const { data: activeTokens, error: tokenError } = await svc.from("gmail_oauth_tokens")
        .select("mailbox_id,google_account_email")
        .eq("email", mailboxEmail.trim().toLowerCase())
        .eq("is_active", true)
        .in("mailbox_id", assignmentIds)
        .order("updated_at", { ascending: false });
      if (tokenError) throw tokenError;
      const requestedGoogleAccount = String(body?.googleAccountEmail || "").trim().toLowerCase();
      const selectedToken = (activeTokens || []).find((row: any) =>
        !requestedGoogleAccount || String(row.google_account_email || "").trim().toLowerCase() === requestedGoogleAccount
      );
      googleAccountEmail = selectedToken?.google_account_email;
      googleMailboxId = selectedToken?.mailbox_id;
      if (!googleAccountEmail || !googleMailboxId) return new Response(JSON.stringify({ error: "No active authorized Google account is connected to this mailbox" }), { status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    } else {
      // Scheduled callers must identify one explicitly active mailbox assignment
      // and the Google identity approved on that assignment. Do not let the
      // service-role path select an arbitrary token for a shared mailbox.
      if (!mailboxEmail) return new Response(JSON.stringify({ error: "mailboxEmail is required" }), { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } });
      mailboxEmail = mailboxEmail.trim().toLowerCase();
      const requestedMailboxId = String(body?.mailboxId || "").trim();
      const requestedGoogleAccount = String(body?.googleAccountEmail || "").trim().toLowerCase();
      if (!requestedMailboxId || !requestedGoogleAccount) {
        return new Response(JSON.stringify({ error: "Scheduled Gmail sync requires an active mailbox assignment and Google account identity" }), { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } });
      }

      const { data: assignment, error: assignmentError } = await svc.from("admin_mailboxes")
        .select("id,user_id")
        .eq("id", requestedMailboxId)
        .eq("mailbox_email", mailboxEmail)
        .eq("mailbox_provider", "gmail")
        .eq("status", "active")
        .maybeSingle();
      if (assignmentError) throw assignmentError;
      if (!assignment) {
        return new Response(JSON.stringify({ error: "Scheduled Gmail sync assignment is not active" }), { status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" } });
      }

      const { data: activeTokens, error: tokenError } = await svc.from("gmail_oauth_tokens")
        .select("mailbox_id,google_account_email")
        .eq("email", mailboxEmail)
        .eq("mailbox_id", assignment.id)
        .eq("is_active", true);
      if (tokenError) throw tokenError;
      const selectedToken = (activeTokens || []).find((row: any) =>
        String(row.google_account_email || "").trim().toLowerCase() === requestedGoogleAccount
      );
      if (!selectedToken) {
        return new Response(JSON.stringify({ error: "Scheduled Gmail sync token is not active for this mailbox identity" }), { status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" } });
      }
      googleAccountEmail = selectedToken.google_account_email;
      googleMailboxId = selectedToken.mailbox_id;
      gmailOwnerUserId = assignment.user_id;
    }

    if (!gmailOwnerUserId || !googleMailboxId || !googleAccountEmail) {
      return new Response(JSON.stringify({ error: "Gmail sync could not establish the exact private mailbox owner and Google identity" }), { status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }

    if (!mailboxEmail) return new Response(JSON.stringify({ error: "mailboxEmail is required" }), { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    mailboxEmail = mailboxEmail.trim().toLowerCase();

    let synced = 0;
    let scopeRestricted = false;
    const rateLimitState: { error: GmailApiRateLimitError | null } = { error: null };
    const errors: string[] = [];

    // Acquire one atomic lock per owner / assignment / Google identity. A
    // concurrent request or an active quota cooldown is a clean skip, not a
    // reason to make more Gmail API calls.
    syncLockScope = {
      mailboxId: googleMailboxId,
      googleAccountEmail: googleAccountEmail.toLowerCase(),
      ownerUserId: gmailOwnerUserId,
    };
    const { data: lockAcquired, error: lockError } = await svc.rpc("acquire_gmail_sync_lock", {
      p_mailbox_id: syncLockScope.mailboxId,
      p_google_account_email: syncLockScope.googleAccountEmail,
      p_owner_user_id: syncLockScope.ownerUserId,
    });
    if (lockError) throw lockError;
    if (lockAcquired !== true) {
      return new Response(JSON.stringify({
        success: false, partial: true, skipped: true,
        reason: "cooldown_or_sync_in_progress",
        mailboxEmail, googleAccountEmail,
      }), { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }
    syncLockAcquired = true;

    // Refresh/read the OAuth token once per sync. The previous implementation
    // re-read the token row before every Gmail API call and processed messages
    // serially, which could hit Supabase Edge's wall-clock limit on a full inbox.
    const accessToken = await getValidAccessToken(svc, mailboxEmail, googleAccountEmail, googleMailboxId);

    // Fetch label lists concurrently, then de-duplicate message IDs. When one
    // message appears under multiple labels, preserve the previous source-order
    // precedence by letting the later label entry win.
    const sourceResults = await Promise.all(SYNC_SOURCES.map(async (source) => {
      try {
        const list = await gmailFetch(
          svc, mailboxEmail, source.path(maxPerLabel), {}, googleAccountEmail, googleMailboxId, accessToken,
        );
        return { source, ids: (list.messages || []) as { id: string }[] };
      } catch (sourceErr: any) {
        const message = String(sourceErr?.message || sourceErr);
        if (sourceErr instanceof GmailApiRateLimitError) rateLimitState.error = sourceErr;
        else if (message.includes("Gmail API [429]")) {
          rateLimitState.error = new GmailApiRateLimitError(message, new Date(Date.now() + 15 * 60 * 1000).toISOString());
        }
        if (/metadata scope/i.test(message)) scopeRestricted = true;
        if (!rateLimitState.error) errors.push(`source ${source.name}: ${message}`);
        return { source, ids: [] as { id: string }[] };
      }
    }));

    const sourceRateLimitError = rateLimitState.error;
    if (sourceRateLimitError) {
      const { data: retryAt, error: cooldownError } = await svc.rpc("record_gmail_sync_rate_limit", {
        p_mailbox_id: syncLockScope!.mailboxId,
        p_google_account_email: syncLockScope!.googleAccountEmail,
        p_owner_user_id: syncLockScope!.ownerUserId,
        p_retry_after: sourceRateLimitError.retryAt,
      });
      if (cooldownError) throw cooldownError;
      await svc.rpc("release_gmail_sync_lock", {
        p_mailbox_id: syncLockScope!.mailboxId,
        p_google_account_email: syncLockScope!.googleAccountEmail,
        p_owner_user_id: syncLockScope!.ownerUserId,
      });
      syncLockAcquired = false;
      return new Response(JSON.stringify({
        success: false, partial: true, rateLimited: true,
        retryAt: retryAt || sourceRateLimitError.retryAt,
        mailboxEmail, googleAccountEmail, synced: 0,
        error: "Google is rate-limiting this account. Sync is paused until the retry time.",
      }), { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }

    const messageSources = new Map<string, (typeof SYNC_SOURCES)[number]>();
    for (const result of sourceResults) {
      for (const item of result.ids) {
        if (item?.id) messageSources.set(item.id, result.source);
      }
    }

    const queuedMessages = [...messageSources.entries()].map(([id, source]) => ({ id, source }));
    await mapWithConcurrency(queuedMessages, 5, async ({ id, source }) => {
      if (rateLimitState.error) return;
      try {
        const full = await gmailFetch(
          svc, mailboxEmail, `/users/me/messages/${id}?format=full`, {}, googleAccountEmail, googleMailboxId, accessToken,
        );
        const parsed = parseMessage(full);
        const labels = parsed.labelIds || [];
        const folder = source.name === "ARCHIVE" ? "archive" : gmailLabelsToFolder(labels);
        const isSent = labels.includes("SENT") || folder === "sent";
        const sender = extractEmailAddress(parsed.from);
        const recipient = extractEmailAddress(parsed.to);

        // admin_emails is mailbox-scoped through from/to. Normalize the
        // company mailbox to the exact email address so the frontend can
        // reliably place messages in the selected mailbox's folders even
        // when Gmail returns headers such as "Name <sales@...>".
        const fromEmail = isSent ? mailboxEmail : (sender || mailboxEmail);
        const toEmail = isSent ? (recipient || mailboxEmail) : mailboxEmail;

        const internalDate = Number(parsed.internalDate || 0);
        const createdAt = Number.isFinite(internalDate) && internalDate > 0 ? new Date(internalDate).toISOString() : new Date().toISOString();
        const fromName = String(parsed.from || "").match(/^\s*["']?([^"<]+?)["']?\s*</)?.[1]?.trim() || null;
        const { error: upsertError } = await svc.from("admin_emails").upsert(
          {
            from_email: fromEmail,
            from_name: isSent ? null : fromName,
            to_email: toEmail,
            to_name: null,
            subject: parsed.subject,
            body: parsed.body || parsed.text || parsed.snippet,
            html: parsed.html || null,
            folder,
            source: "gmail",
            account_email: mailboxEmail,
            gmail_owner_user_id: gmailOwnerUserId,
            gmail_mailbox_id: googleMailboxId,
            gmail_google_account_email: googleAccountEmail,
            is_read: !labels.includes("UNREAD"),
            is_starred: labels.includes("STARRED"),
            attachments: Array.isArray(parsed.attachments) ? parsed.attachments : [],
            external_ref: parsed.id,
            created_at: createdAt,
            updated_at: new Date().toISOString(),
          },
          { onConflict: "source,external_ref,gmail_scope" },
        );

        if (upsertError) {
          errors.push(`${id}: ${upsertError.message}`);
          return;
        }

        const messageMetadata = {
          cc: parsed.cc || "", bcc: parsed.bcc || "", thread_id: parsed.threadId || null,
          direction: isSent ? "outbound" : "inbound", account_email: mailboxEmail,
          gmail_owner_user_id: gmailOwnerUserId,
          gmail_mailbox_id: googleMailboxId,
          gmail_google_account_email: googleAccountEmail,
        };
        const { data: existingDelivery, error: deliveryLookupError } = await svc.from("email_delivery_events")
          .select("id,metadata").eq("provider", "gmail").eq("provider_message_id", parsed.id)
          .eq("source_reference", mailboxEmail)
          .eq("gmail_google_account_email", googleAccountEmail)
          .eq("gmail_owner_user_id", gmailOwnerUserId)
          .order("created_at", { ascending: false }).limit(1).maybeSingle();
        if (deliveryLookupError) {
          errors.push(`${id}: mailbox recipient metadata lookup failed: ${deliveryLookupError.message}`);
        } else if (existingDelivery) {
          const { error: deliveryUpdateError } = await svc.from("email_delivery_events")
            .update({
              metadata: { ...(existingDelivery.metadata || {}), ...messageMetadata },
              gmail_mailbox_id: googleMailboxId,
              gmail_owner_user_id: gmailOwnerUserId,
              gmail_google_account_email: googleAccountEmail,
              updated_at: new Date().toISOString(),
            })
            .eq("id", existingDelivery.id);
          if (deliveryUpdateError) errors.push(`${id}: mailbox recipient metadata update failed: ${deliveryUpdateError.message}`);
        } else {
          const { error: deliveryInsertError } = await svc.from("email_delivery_events").insert({
            event_key: "gmail_sync:" + gmailOwnerUserId + ":" + mailboxEmail + ":" + googleAccountEmail + ":" + parsed.id,
            gmail_owner_user_id: gmailOwnerUserId,
            gmail_mailbox_id: googleMailboxId,
            gmail_google_account_email: googleAccountEmail,
            recipient_email: isSent ? (recipient || mailboxEmail) : mailboxEmail,
            recipient_user_id: null,
            recipient_name: null,
            subject: parsed.subject,
            provider: "gmail",
            sender_email: fromEmail,
            sender_name: fromName,
            template_key: isSent ? "gmail_synced_sent" : "gmail_synced_inbound",
            source_function: "gmail-sync-to-db",
            source_reference: mailboxEmail,
            status: isSent ? "sent" : "received",
            attempt_count: 1,
            retryable: false,
            provider_message_id: parsed.id,
            metadata: messageMetadata,
            payload: {},
            created_at: createdAt,
            updated_at: new Date().toISOString(),
          });
          if (deliveryInsertError) errors.push(`${id}: mailbox recipient metadata save failed: ${deliveryInsertError.message}`);
        }
        synced++;
      } catch (msgErr: any) {
        const message = String(msgErr?.message || msgErr);
        if (msgErr instanceof GmailApiRateLimitError) rateLimitState.error = msgErr;
        else if (message.includes("Gmail API [429]")) {
          rateLimitState.error = new GmailApiRateLimitError(message, new Date(Date.now() + 15 * 60 * 1000).toISOString());
        }
        if (/metadata scope/i.test(message)) scopeRestricted = true;
        else if (!rateLimitState.error) errors.push(`${id}: ${message}`);
      }
    });

    const messageRateLimitError = rateLimitState.error;
    if (messageRateLimitError) {
      const { data: retryAt, error: cooldownError } = await svc.rpc("record_gmail_sync_rate_limit", {
        p_mailbox_id: syncLockScope!.mailboxId,
        p_google_account_email: syncLockScope!.googleAccountEmail,
        p_owner_user_id: syncLockScope!.ownerUserId,
        p_retry_after: messageRateLimitError.retryAt,
      });
      if (cooldownError) throw cooldownError;
      await svc.rpc("release_gmail_sync_lock", {
        p_mailbox_id: syncLockScope!.mailboxId,
        p_google_account_email: syncLockScope!.googleAccountEmail,
        p_owner_user_id: syncLockScope!.ownerUserId,
      });
      syncLockAcquired = false;
      return new Response(JSON.stringify({
        success: false, partial: true, rateLimited: true,
        retryAt: retryAt || messageRateLimitError.retryAt,
        mailboxEmail, googleAccountEmail, synced,
        error: "Google is rate-limiting this account. Sync is paused until the retry time.",
      }), { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }

    const partial = errors.length > 0 || scopeRestricted;
    await svc.rpc("release_gmail_sync_lock", {
      p_mailbox_id: syncLockScope!.mailboxId,
      p_google_account_email: syncLockScope!.googleAccountEmail,
      p_owner_user_id: syncLockScope!.ownerUserId,
    });
    syncLockAcquired = false;
    return new Response(JSON.stringify({
      success: !partial,
      partial,
      error: errors.length > 0 ? `Gmail sync completed with ${errors.length} record issue(s).` : scopeRestricted ? "Gmail access is limited; reconnect the mailbox to retrieve full message metadata." : undefined,
      mailboxEmail, synced, scopeRestricted, errorCount: errors.length, errors: errors.slice(0, 10),
    }), { status: errors.length > 0 ? (synced > 0 ? 207 : 502) : 200, headers: { ...corsHeaders, "Content-Type": "application/json" } });
  } catch (error: any) {
    if (syncLockAcquired && syncLockScope && svc) {
      await svc.rpc("release_gmail_sync_lock", {
        p_mailbox_id: syncLockScope.mailboxId,
        p_google_account_email: syncLockScope.googleAccountEmail,
        p_owner_user_id: syncLockScope.ownerUserId,
      });
      syncLockAcquired = false;
    }
    if (error instanceof GmailReauthorizationRequired) {
      // This is an expected account-maintenance state, not an importer crash.
      // The exact token row has already been marked inactive so cron will skip
      // it until an authorized mailbox owner reconnects Google.
      console.warn("Gmail mailbox requires OAuth reconnection");
      return new Response(JSON.stringify({
        success: false,
        needsReauthorization: true,
        error: "Google authorization expired or was revoked. Reconnect this mailbox to resume syncing.",
      }), { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }
    console.error("gmail-sync-to-db error:", error);
    return new Response(JSON.stringify({ error: error.message }), { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } });
  }
});
