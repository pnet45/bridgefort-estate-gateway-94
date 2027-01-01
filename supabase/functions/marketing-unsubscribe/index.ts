import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.4";

const html = (title: string, message: string, status = 200) => new Response(
  `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title></head><body style="margin:0;background:#f4f0fa;font-family:Arial,sans-serif;color:#292331"><main style="max-width:560px;margin:8vh auto;padding:32px 24px;background:#fff;border-radius:16px;box-shadow:0 8px 30px #24123818"><h1 style="color:#5b2a86">${title}</h1><p style="line-height:1.7">${message}</p><p style="color:#806d8d;font-size:13px">Bridgefort Homes Development Ltd.</p></main></body></html>`,
  { status, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } },
);

Deno.serve(async (req) => {
  if (req.method !== "GET" && req.method !== "POST") return html("Request not supported", "Please use the unsubscribe link in your Bridgefort email.", 405);
  const url = new URL(req.url);
  const token = (url.searchParams.get("token") || (req.method === "POST" ? (await req.formData()).get("token") : "") || "").toString().trim();
  if (!/^[A-Za-z0-9_-]{40,100}$/.test(token)) return html("Invalid link", "This unsubscribe link is invalid or incomplete.", 400);

  const supabase = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    { auth: { persistSession: false, autoRefreshToken: false } },
  );
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  const tokenHash = Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, "0")).join("");
  const { data: record, error: tokenError } = await supabase
    .from("marketing_email_unsubscribe_tokens")
    .select("email,revoked_at")
    .eq("token_hash", tokenHash)
    .maybeSingle();
  if (tokenError || !record || record.revoked_at) return html("Link expired", "This unsubscribe link is no longer valid. Please contact info@bridgeforthomes.com if you need assistance.", 400);

  const email = String(record.email).trim().toLowerCase();
  const now = new Date().toISOString();
  const { error: suppressError } = await supabase.from("marketing_email_suppressions").upsert({
    email, reason: "recipient_unsubscribe", source: "email_link", updated_at: now,
  }, { onConflict: "email" });
  if (suppressError) return html("Unable to update preferences", "Please try again later or contact info@bridgeforthomes.com.", 500);

  // Keep newsletter status and account-level marketing preferences in sync.
  const [subscribers, subscriptions] = await Promise.all([
    supabase.from("newsletter_subscribers").update({ is_active: false }).ilike("email", email),
    supabase.from("newsletter_subscriptions").update({ is_active: false }).ilike("email", email),
  ]);
  if (subscribers.error || subscriptions.error) {
    console.error("Newsletter unsubscribe sync warning", subscribers.error?.message, subscriptions.error?.message);
  }

  for (let page = 1; page <= 100; page++) {
    const { data, error } = await supabase.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) { console.error("Account preference lookup failed", error.message); break; }
    const users = data?.users || [];
    const matches = users.filter((user) => String(user.email || "").trim().toLowerCase() === email);
    for (const user of matches) {
      const { error: preferenceError } = await supabase.from("email_preferences").upsert({
        user_id: user.id, marketing_enabled: false, updated_at: now,
      }, { onConflict: "user_id" });
      if (preferenceError) console.error("Account preference update failed", preferenceError.message);
    }
    if (users.length < 1000) break;
  }

  await supabase.from("marketing_email_unsubscribe_tokens").update({ used_at: now }).eq("token_hash", tokenHash);
  return html("You are unsubscribed", "Your email address has been removed from Bridgefort marketing emails. You may still receive essential account, payment or property-service messages where applicable.");
});
