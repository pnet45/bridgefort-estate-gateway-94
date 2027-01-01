import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.4";
import { Resend } from "https://esm.sh/resend@2.0.0";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-bridgefort-cron-token",
};

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { ...corsHeaders, "Content-Type": "application/json" },
});

async function authorized(supabase: any, req: Request) {
  const token = req.headers.get("x-bridgefort-cron-token")?.trim();
  if (!token) return false;
  const { data, error } = await supabase
    .from("automation_secrets")
    .select("secret_hash")
    .eq("secret_name", "inactive_account_reminders")
    .eq("is_active", true)
    .maybeSingle();
  if (error || !data?.secret_hash) return false;
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  const hash = Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, "0")).join("");
  return hash === data.secret_hash;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  const supabase = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    { auth: { persistSession: false, autoRefreshToken: false } },
  );

  if (!(await authorized(supabase, req))) return json({ error: "Unauthorized" }, 401);

  const resendKey = Deno.env.get("RESEND_API_KEY");
  if (!resendKey) return json({ error: "RESEND_API_KEY is not configured" }, 500);
  const resend = new Resend(resendKey);

  // Queue one digest per assigned staff member before processing outbound mail.
  // The RPC is idempotent and only includes leads created after its activation point.
  const { data: digestResult, error: digestError } = await supabase.rpc("queue_crm_lead_assignment_digests");
  if (digestError) return json({ error: "Unable to queue CRM assignment digests", detail: digestError.message }, 500);

  const cutoff = new Date(Date.now() - 10 * 60 * 1000).toISOString();
  const { data: candidates, error: fetchError } = await supabase
    .from("email_delivery_events")
    .select("id,event_key,recipient_email,recipient_name,subject,attempt_count,payload,provider,sender_email,sender_name")
    .eq("provider", "resend")
    .eq("retryable", true)
    .in("status", ["failed", "queued"])
    .lt("updated_at", cutoff)
    .lt("attempt_count", 3)
    .order("updated_at", { ascending: true })
    .limit(50);

  if (fetchError) return json({ error: fetchError.message }, 500);

  let retried = 0;
  let sent = 0;
  let failed = 0;
  let quotaPaused = false;

  for (const event of candidates ?? []) {
    const payload = event.payload ?? {};
    const validRecipients = Array.isArray(payload.to)
      && payload.to.length > 0
      && payload.to.every((recipient: unknown) =>
        typeof recipient === "string" && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipient.trim())
      );
    if (typeof payload.html !== "string" || !payload.html.trim() || !validRecipients) {
      // Keep the historical event for audit, but stop retrying an unusable
      // payload. Never reconstruct or resend old messages from partial data.
      await supabase.from("email_delivery_events").update({
        retryable: false,
        error_message: "Retry disabled: stored delivery payload is incomplete or invalid. No email was sent.",
        updated_at: new Date().toISOString(),
      }).eq("id", event.id).in("status", ["failed", "queued"]);
      continue;
    }

    const nextAttempt = Number(event.attempt_count ?? 0) + 1;
    const { data: claimed, error: claimError } = await supabase
      .from("email_delivery_events")
      .update({
        status: "sending",
        attempt_count: nextAttempt,
        error_message: null,
        updated_at: new Date().toISOString(),
      })
      .eq("id", event.id)
      .in("status", ["failed", "queued"])
      .select("id")
      .maybeSingle();

    if (claimError || !claimed) continue;

    retried++;
    try {
      const result = await resend.emails.send({
        from: payload.from || `${event.sender_name || "Bridgefort Homes Development Ltd"} <${event.sender_email || "noreply@bridgeforthomes.com"}>`,
        to: payload.to,
        ...(Array.isArray(payload.cc) && payload.cc.length ? { cc: payload.cc } : {}),
        ...(Array.isArray(payload.bcc) && payload.bcc.length ? { bcc: payload.bcc } : {}),
        subject: payload.subject || event.subject,
        html: payload.html,
        text: payload.text || undefined,
      });
      const providerId = result?.data?.id ?? null;
      if (result?.error) {
        throw new Error(result.error.message || "Resend delivery failed");
      }

      await supabase.from("email_delivery_events").update({
        status: "sent",
        provider_message_id: providerId,
        sent_at: new Date().toISOString(),
        error_message: null,
        updated_at: new Date().toISOString(),
      }).eq("id", event.id);
      sent++;
    } catch (error) {
      const message = error instanceof Error ? error.message : "Unknown retry error";
      const quotaExhausted = /daily.*quota|quota.*(exceed|exhaust|limit)|rate.?limit.*email/i.test(message);
      if (quotaExhausted) {
        // Provider quota is account-wide. Preserve this event as retryable but
        // pause it for 24 hours and stop this run to avoid burning retries.
        await supabase.from("email_delivery_events").update({
          status: "failed",
          retryable: true,
          attempt_count: Math.max(0, nextAttempt - 1),
          error_message: "Resend daily sending quota exhausted. Delivery paused for 24 hours; no further attempts will be made during the pause.",
          updated_at: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
        }).eq("id", event.id);
        quotaPaused = true;
        break;
      }
      await supabase.from("email_delivery_events").update({
        status: "failed",
        retryable: nextAttempt < 3,
        error_message: message.slice(0, 2000),
        updated_at: new Date().toISOString(),
      }).eq("id", event.id);
      failed++;
    }
  }


  // Finalize scheduled marketing run records after every queued message reaches a terminal state.
  const { data: marketingRuns, error: marketingRunsError } = await supabase
    .from("marketing_campaign_runs")
    .select("run_key,campaign_key")
    .eq("status", "queued")
    .order("created_at", { ascending: true })
    .limit(100);
  if (marketingRunsError) console.error("Unable to inspect marketing campaign runs", marketingRunsError.message);
  for (const run of marketingRuns ?? []) {
    const events: any[] = [];
    let offset = 0;
    let readFailed = false;
    while (offset < 100000) {
      const { data, error } = await supabase.from("email_delivery_events")
        .select("status,retryable,attempt_count")
        .like("event_key", run.run_key + ":%")
        .range(offset, offset + 999);
      if (error) { readFailed = true; console.error("Marketing delivery audit read failed", error.message); break; }
      events.push(...(data ?? []));
      if (!data || data.length < 1000) break;
      offset += 1000;
    }
    if (readFailed || !events.length) continue;
    const pending = events.some((event: any) =>
      event.status === "queued" || event.status === "sending" ||
      (event.status === "failed" && event.retryable && Number(event.attempt_count || 0) < 3)
    );
    if (pending) continue;
    const sentCount = events.filter((event: any) => ["sent", "delivered", "opened", "clicked"].includes(event.status)).length;
    const failedCount = events.filter((event: any) => ["failed", "bounced", "complained", "suppressed"].includes(event.status)).length;
    const finalStatus = failedCount ? "completed_with_errors" : "completed";
    await supabase.from("marketing_campaign_runs").update({
      status: finalStatus, lock_until: null, updated_at: new Date().toISOString(),
    }).eq("run_key", run.run_key).eq("status", "queued");
    await supabase.from("crm_automation_campaigns").update({
      last_run_status: finalStatus, last_run_count: sentCount, updated_at: new Date().toISOString(),
    }).eq("campaign_key", run.campaign_key);
  }

  // Close annual New Year runs only after every queued delivery has reached a terminal state.
  const lagosYear = Number(new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Lagos", year: "numeric" }).format(new Date()));
  const { data: annualRuns } = await supabase.from("new_year_email_runs")
    .select("run_year").eq("status", "queued").lte("run_year", lagosYear);
  for (const run of annualRuns ?? []) {
    const prefix = `annual_new_year_greeting:${run.run_year}:`;
    const annualEvents: any[] = [];
    let annualEventsError: any = null;
    for (let offset = 0; offset < 100000; offset += 1000) {
      const { data, error } = await supabase.from("email_delivery_events")
        .select("status,retryable,attempt_count").like("event_key", prefix + "%")
        .range(offset, offset + 999);
      if (error) { annualEventsError = error; break; }
      annualEvents.push(...(data ?? []));
      if (!data || data.length < 1000) break;
    }
    if (annualEventsError || !annualEvents.length) continue;
    const pending = annualEvents.some((event: any) =>
      event.status === "queued" || event.status === "sending" ||
      (event.status === "failed" && event.retryable && Number(event.attempt_count || 0) < 3)
    );
    if (pending) continue;
    const sentCount = annualEvents.filter((event: any) => event.status === "sent").length;
    const failedCount = annualEvents.filter((event: any) => event.status !== "sent").length;
    const finalStatus = failedCount ? "completed_with_errors" : "completed";
    await supabase.from("new_year_email_runs").update({
      status: finalStatus, completed_at: new Date().toISOString(), lock_until: null,
      sent_count: sentCount, failed_count: failedCount, updated_at: new Date().toISOString(),
    }).eq("run_year", run.run_year);
    await supabase.from("crm_automation_campaigns").update({
      last_run_status: finalStatus, last_run_count: sentCount, updated_at: new Date().toISOString(),
    }).eq("campaign_key", "annual_new_year_greeting");
  }

  return json({
    success: failed === 0 && !quotaPaused,
    quotaPaused,
    digestsQueued: digestResult?.digests_queued ?? 0,
    candidates: candidates?.length ?? 0,
    retried,
    sent,
    failed,
  }, failed ? 207 : 200);
});
