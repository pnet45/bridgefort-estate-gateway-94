import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.4";

function escapeHtml(value: string) {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function page(title: string, message: string, status = 200, token?: string, confirm = false) {
  const action = token ? `<form method="post" action="?token=${encodeURIComponent(token)}"><button type="submit" style="display:inline-block;margin-top:16px;padding:12px 20px;border:0;border-radius:8px;background:#5b2a86;color:#fff;font-weight:700;cursor:pointer">Confirm unsubscribe</button></form>` : "";
  return new Response(
    `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(title)}</title></head><body style="margin:0;background:#f4f0fa;font-family:Arial,sans-serif;color:#292331"><main style="max-width:560px;margin:8vh auto;padding:32px 24px;background:#fff;border-radius:16px;box-shadow:0 8px 30px #24123818"><h1 style="color:#5b2a86">${escapeHtml(title)}</h1><p style="line-height:1.7">${escapeHtml(message)}</p>${confirm ? action : ""}<p style="color:#806d8d;font-size:13px;margin-top:28px">Bridgefort Homes Development Ltd.</p></main></body></html>`,
    { status, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } },
  );
}

async function readToken(req: Request): Promise<string> {
  const url = new URL(req.url);
  const queryToken = url.searchParams.get("token") || "";
  if (queryToken) return queryToken.trim();
  if (req.method === "POST") {
    try {
      const form = await req.formData();
      return String(form.get("token") || "").trim();
    } catch {
      return "";
    }
  }
  return "";
}

Deno.serve(async (req) => {
  if (req.method !== "GET" && req.method !== "POST") return page("Request not supported", "Please use the unsubscribe link in your Bridgefort email.", 405);
  const token = await readToken(req);
  if (!/^[A-Za-z0-9_-]{40,100}$/.test(token)) return page("Invalid link", "This unsubscribe link is invalid or incomplete.", 400);

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !serviceRoleKey) return page("Temporarily unavailable", "Please try again later or contact info@bridgeforthomes.com.", 503);
  const supabase = createClient(supabaseUrl, serviceRoleKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  const tokenHash = Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, "0")).join("");
  const { data: record, error: tokenError } = await supabase
    .from("marketing_email_unsubscribe_tokens")
    .select("email,revoked_at")
    .eq("token_hash", tokenHash)
    .maybeSingle();
  if (tokenError || !record || record.revoked_at) {
    return page("Link expired", "This unsubscribe link is no longer valid. Please contact info@bridgeforthomes.com if you need assistance.", 400);
  }

  // A GET request only displays a confirmation page. This prevents mail-security
  // link scanners from unsubscribing recipients without an intentional action.
  if (req.method === "GET") {
    return page("Manage your Bridgefort emails", "Confirm that you want to stop receiving marketing emails and newsletters. Essential account, payment and property-service messages remain unaffected.", 200, token, true);
  }

  const email = String(record.email).trim().toLowerCase();
  const now = new Date().toISOString();
  const { error: suppressError } = await supabase.from("marketing_email_suppressions").upsert({
    email, reason: "recipient_unsubscribe", source: "email_link", updated_at: now,
  }, { onConflict: "email" });
  if (suppressError) return page("Unable to update preferences", "Please try again later or contact info@bridgeforthomes.com.", 500);

  const [subscribers, subscriptions] = await Promise.all([
    supabase.from("newsletter_subscribers").update({ is_active: false }).ilike("email", email),
    supabase.from("newsletter_subscriptions").update({ is_active: false }).ilike("email", email),
  ]);
  if (subscribers.error || subscriptions.error) {
    console.error("Newsletter unsubscribe sync failed", subscribers.error?.message, subscriptions.error?.message);
    return page("Unable to update preferences", "Your marketing opt-out was recorded, but newsletter status could not be synchronised. Please contact info@bridgeforthomes.com.", 500);
  }

  for (let pageNumber = 1; pageNumber <= 100; pageNumber++) {
    const { data, error } = await supabase.auth.admin.listUsers({ page: pageNumber, perPage: 1000 });
    if (error) {
      console.error("Account preference lookup failed", error.message);
      return page("Unable to update preferences", "Your marketing opt-out was recorded, but account preferences could not be synchronised. Please contact info@bridgeforthomes.com.", 500);
    }
    const users = data?.users || [];
    const matches = users.filter((user) => String(user.email || "").trim().toLowerCase() === email);
    for (const user of matches) {
      const { error: preferenceError } = await supabase.from("email_preferences").upsert({
        user_id: user.id, marketing_enabled: false, updated_at: now,
      }, { onConflict: "user_id" });
      if (preferenceError) {
        console.error("Account preference update failed", preferenceError.message);
        return page("Unable to update preferences", "Your marketing opt-out was recorded, but account preferences could not be synchronised. Please contact info@bridgeforthomes.com.", 500);
      }
    }
    if (users.length < 1000) break;
  }

  const { error: usedError } = await supabase.from("marketing_email_unsubscribe_tokens")
    .update({ used_at: now }).eq("token_hash", tokenHash);
  if (usedError) {
    console.error("Unsubscribe token completion failed", usedError.message);
    return page("Unable to complete request", "Your marketing opt-out was recorded. Please contact info@bridgeforthomes.com if you need help.", 500);
  }
  return page("You are unsubscribed", "Your email address has been removed from Bridgefort marketing emails and newsletters. You may still receive essential account, payment or property-service messages where applicable.");
});
