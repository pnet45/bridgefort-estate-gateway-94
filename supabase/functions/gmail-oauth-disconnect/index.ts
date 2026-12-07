import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type" };

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader?.startsWith("Bearer ")) return new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const authed = createClient(supabaseUrl, anonKey, { global: { headers: { Authorization: authHeader } } });
    const { data: userData, error: userError } = await authed.auth.getUser(authHeader.replace("Bearer ", ""));
    if (userError || !userData?.user) return new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } });

    const body = await req.json().catch(() => ({}));
    const mailbox = String(body?.mailboxEmail || "").trim().toLowerCase();
    const googleAccountEmail = String(body?.googleAccountEmail || "").trim().toLowerCase();
    if (!mailbox) return new Response(JSON.stringify({ error: "mailboxEmail is required" }), { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } });

    const svc = createClient(supabaseUrl, serviceKey);
    const { data: canWrite } = await svc.rpc("user_has_permission", { _user_id: userData.user.id, _permission_key: "mailbox:write" });
    if (!canWrite) return new Response(JSON.stringify({ error: "Forbidden" }), { status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    const { data: access, error: accessError } = await svc.rpc("user_mailbox_access", { _user_id: userData.user.id, _mailbox_email: mailbox, _provider: "gmail" });
    if (accessError || !access) return new Response(JSON.stringify({ error: "Forbidden: mailbox access denied" }), { status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" } });

    // Disconnect only connections stored against this user's own active
    // assignment(s), never another administrator's OAuth token.
    const { data: assignments, error: assignmentError } = await svc.from("admin_mailboxes")
      .select("id, provider_account_id")
      .eq("user_id", userData.user.id)
      .eq("mailbox_email", mailbox)
      .eq("mailbox_provider", "gmail")
      .eq("status", "active");
    if (assignmentError) return new Response(JSON.stringify({ error: assignmentError.message }), { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    const assignmentIds = (assignments || []).map((row: any) => row.id);
    if (!assignmentIds.length) return new Response(JSON.stringify({ error: "Active individual mailbox assignment not found" }), { status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    const allowedAccounts = [...new Set((assignments || []).flatMap((row: any) => (row.provider_account_id || "").split(/[,;\\n]+/).map((value: string) => value.trim().toLowerCase()).filter(Boolean)))];
    if (googleAccountEmail && !allowedAccounts.includes(googleAccountEmail)) return new Response(JSON.stringify({ error: "Google account is not assigned to your mailbox access" }), { status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    let query = svc.from("gmail_oauth_tokens").delete().eq("email", mailbox).in("mailbox_id", assignmentIds);
    if (googleAccountEmail) query = query.ilike("google_account_email", googleAccountEmail);
    const { error: deleteError } = await query;
    if (deleteError) return new Response(JSON.stringify({ error: deleteError.message }), { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    return new Response(JSON.stringify({ success: true, mailboxEmail: mailbox, googleAccountEmail: googleAccountEmail || null }), { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } });
  } catch (error: any) {
    console.error("gmail-oauth-disconnect error:", error);
    return new Response(JSON.stringify({ error: error?.message || "Unable to disconnect Gmail" }), { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } });
  }
});
