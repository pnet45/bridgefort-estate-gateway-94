import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.4";

const ALLOWED_ORIGINS = new Set(["https://bridgeforthomes.com", "https://www.bridgeforthomes.com"]);
const PREFERENCE_KEYS = [
  "marketing_enabled",
  "account_updates_enabled",
  "training_enabled",
  "travel_enabled",
  "property_updates_enabled",
] as const;
type PreferenceKey = typeof PREFERENCE_KEYS[number];

const defaults = {
  marketing_enabled: true,
  account_updates_enabled: true,
  training_enabled: true,
  travel_enabled: true,
  property_updates_enabled: true,
};

function response(req: Request, body: unknown, status = 200) {
  const origin = req.headers.get("origin") || "";
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    "Cache-Control": "no-store",
    "Vary": "Origin",
  };
  if (ALLOWED_ORIGINS.has(origin)) {
    headers["Access-Control-Allow-Origin"] = origin;
    headers["Access-Control-Allow-Headers"] = "authorization, x-client-info, apikey, content-type";
    headers["Access-Control-Allow-Methods"] = "GET, POST, OPTIONS";
  }
  return new Response(JSON.stringify(body), { status, headers });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

Deno.serve(async (req) => {
  const origin = req.headers.get("origin") || "";
  if (req.method === "OPTIONS") {
    if (!ALLOWED_ORIGINS.has(origin)) return response(req, { error: "Origin not allowed" }, 403);
    return new Response(null, {
      headers: {
        "Access-Control-Allow-Origin": origin,
        "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
        "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
        "Vary": "Origin",
      },
    });
  }
  if (!ALLOWED_ORIGINS.has(origin)) return response(req, { error: "Origin not allowed" }, 403);
  if (req.method !== "GET" && req.method !== "POST") return response(req, { error: "Method not allowed" }, 405);

  const authorization = req.headers.get("authorization") || "";
  const jwt = authorization.startsWith("Bearer ") ? authorization.slice(7).trim() : "";
  if (!jwt) return response(req, { error: "Authentication required" }, 401);

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !anonKey || !serviceRoleKey) return response(req, { error: "Email preferences are temporarily unavailable" }, 503);

  const userClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: authData, error: authError } = await userClient.auth.getUser(jwt);
  const user = authData?.user;
  if (authError || !user?.id || !user.email) return response(req, { error: "Invalid session" }, 401);

  const service = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const email = user.email.trim().toLowerCase();
  const now = new Date().toISOString();

  if (req.method === "GET") {
    const [{ data: stored, error: preferenceError }, { data: suppression, error: suppressionError }, { data: inactiveSubscriber, error: subscriberError }, { data: inactiveSubscription, error: subscriptionError }] = await Promise.all([
      service.from("email_preferences").select("marketing_enabled,account_updates_enabled,training_enabled,travel_enabled,property_updates_enabled").eq("user_id", user.id).maybeSingle(),
      service.from("marketing_email_suppressions").select("email").eq("email", email).maybeSingle(),
      service.from("newsletter_subscribers").select("id").ilike("email", email).eq("is_active", false).limit(1),
      service.from("newsletter_subscriptions").select("id").ilike("email", email).eq("is_active", false).limit(1),
    ]);
    if (preferenceError || suppressionError || subscriberError || subscriptionError) {
      console.error("Email preference read failed", preferenceError?.message, suppressionError?.message, subscriberError?.message, subscriptionError?.message);
      return response(req, { error: "Could not load email preferences" }, 500);
    }
    const marketingBlocked = Boolean(suppression) || Boolean(inactiveSubscriber?.length) || Boolean(inactiveSubscription?.length);
    return response(req, {
      preferences: {
        ...defaults,
        ...(stored || {}),
        marketing_enabled: Boolean(stored?.marketing_enabled ?? true) && !marketingBlocked,
      },
    });
  }

  let raw: string;
  try {
    raw = await req.text();
    if (new TextEncoder().encode(raw).byteLength > 8_192) return response(req, { error: "Preference request is too large" }, 413);
  } catch {
    return response(req, { error: "Could not read preference request" }, 400);
  }
  let payload: unknown;
  try {
    payload = JSON.parse(raw);
  } catch {
    return response(req, { error: "Invalid JSON request" }, 400);
  }
  if (!isRecord(payload)) return response(req, { error: "Invalid preference request" }, 400);

  const updates: Partial<Record<PreferenceKey, boolean>> = {};
  for (const key of PREFERENCE_KEYS) {
    if (Object.prototype.hasOwnProperty.call(payload, key)) {
      if (typeof payload[key] !== "boolean") return response(req, { error: `${key} must be a boolean` }, 400);
      updates[key] = payload[key] as boolean;
    }
  }
  if (!Object.keys(updates).length) return response(req, { error: "No supported preferences were supplied" }, 400);

  const { error: saveError } = await service.from("email_preferences").upsert({
    user_id: user.id,
    ...updates,
    updated_at: now,
  }, { onConflict: "user_id" });
  if (saveError) {
    console.error("Email preference save failed", saveError.message);
    return response(req, { error: "Could not save email preferences" }, 500);
  }

  if (typeof updates.marketing_enabled === "boolean") {
    if (updates.marketing_enabled) {
      const { error: removeError } = await service.from("marketing_email_suppressions").delete().eq("email", email);
      if (removeError) return response(req, { error: "Your marketing opt-in could not be completed. Please try again." }, 500);
      const [subscribers, subscriptions] = await Promise.all([
        service.from("newsletter_subscribers").update({ is_active: true }).ilike("email", email),
        service.from("newsletter_subscriptions").update({ is_active: true }).ilike("email", email),
      ]);
      if (subscribers.error || subscriptions.error) {
        console.error("Newsletter re-subscription sync failed", subscribers.error?.message, subscriptions.error?.message);
        await service.from("marketing_email_suppressions").upsert({
          email, reason: "preference_sync_failed", source: "client_dashboard", updated_at: new Date().toISOString(),
        }, { onConflict: "email" });
        await service.from("email_preferences").upsert({
          user_id: user.id, marketing_enabled: false, updated_at: new Date().toISOString(),
        }, { onConflict: "user_id" });
        return response(req, { error: "Your newsletter preference could not be synchronised. Marketing emails remain paused until this is resolved." }, 500);
      }
    } else {
      const { error: suppressionError } = await service.from("marketing_email_suppressions").upsert({
        email,
        reason: "account_preference",
        source: "client_dashboard",
        updated_at: now,
      }, { onConflict: "email" });
      if (suppressionError) return response(req, { error: "Your marketing opt-out could not be completed. Please try again." }, 500);
      const [subscribers, subscriptions] = await Promise.all([
        service.from("newsletter_subscribers").update({ is_active: false }).ilike("email", email),
        service.from("newsletter_subscriptions").update({ is_active: false }).ilike("email", email),
      ]);
      if (subscribers.error || subscriptions.error) {
        console.error("Newsletter unsubscribe sync failed", subscribers.error?.message, subscriptions.error?.message);
        return response(req, { error: "Your newsletter preference could not be synchronised. Please contact Bridgefort support." }, 500);
      }
    }
  }

  const { data: stored, error: readError } = await service.from("email_preferences")
    .select("marketing_enabled,account_updates_enabled,training_enabled,travel_enabled,property_updates_enabled")
    .eq("user_id", user.id).single();
  if (readError) return response(req, { error: "Preferences were saved but could not be reloaded" }, 500);
  return response(req, { preferences: stored });
});
