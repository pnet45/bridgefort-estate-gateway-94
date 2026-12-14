import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json", "Cache-Control": "no-store" },
  });

const toArrayBuffer = (value: string): ArrayBuffer => {
  const encoded = new TextEncoder().encode(value);
  const copy = new Uint8Array(encoded.byteLength);
  copy.set(encoded);
  return copy.buffer;
};

const encodeBase64 = (bytes: Uint8Array) => {
  let binary = "";
  for (let index = 0; index < bytes.length; index += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(index, index + 0x8000));
  }
  return btoa(binary);
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const publishableKey = Deno.env.get("SUPABASE_ANON_KEY") || Deno.env.get("SUPABASE_PUBLISHABLE_KEY");
    const authorization = req.headers.get("Authorization");
    if (!supabaseUrl || !publishableKey || !authorization?.startsWith("Bearer ")) {
      return json({ error: "Authenticated Staff Communications access is required." }, 401);
    }

    const userClient = createClient(supabaseUrl, publishableKey, {
      global: { headers: { Authorization: authorization } },
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: { user }, error: authError } = await userClient.auth.getUser();
    if (authError || !user) return json({ error: "Your session is invalid or expired." }, 401);

    const { data: allowed, error: permissionError } = await userClient.rpc("admin_has_permission", {
      _permission: "admin:staff_chat",
      _user_id: user.id,
    });
    if (permissionError) return json({ error: "Could not verify Staff Communications permission." }, 500);
    if (allowed !== true) return json({ error: "Staff Communications permission is required." }, 403);

    const turnSecret = Deno.env.get("STAFF_CHAT_TURN_SECRET");
    const turnUrls = (Deno.env.get("STAFF_CHAT_TURN_URLS") || Deno.env.get("STAFF_CHAT_TURN_URL") || "")
      .split(/[;,\s]+/)
      .map((value) => value.trim())
      .filter(Boolean);

    // Calls still work with the public STUN fallback while TURN is not configured.
    // Never put a static TURN shared secret or long-lived credential in a VITE_ variable.
    if (!turnSecret || turnUrls.length === 0) return json({ iceServers: [], turnConfigured: false });

    const configuredTtl = Number(Deno.env.get("STAFF_CHAT_TURN_TTL_SECONDS") || "3600");
    const ttlSeconds = Number.isFinite(configuredTtl)
      ? Math.max(300, Math.min(Math.floor(configuredTtl), 3600))
      : 3600;
    const expiresAt = Math.floor(Date.now() / 1000) + ttlSeconds;
    const username = `${expiresAt}:${user.id}`;
    const key = await crypto.subtle.importKey(
      "raw",
      toArrayBuffer(turnSecret),
      { name: "HMAC", hash: "SHA-1" },
      false,
      ["sign"],
    );
    const signature = await crypto.subtle.sign("HMAC", key, toArrayBuffer(username));
    const credential = encodeBase64(new Uint8Array(signature));

    return json({
      iceServers: [{ urls: turnUrls, username, credential }],
      turnConfigured: true,
      expiresAt,
    });
  } catch (error) {
    console.error("Staff chat ICE configuration failed:", error);
    return json({ error: "Could not prepare secure call connectivity." }, 500);
  }
});
