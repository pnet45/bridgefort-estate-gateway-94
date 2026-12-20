import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  try {
    const auth = req.headers.get("Authorization");
    if (!auth?.startsWith("Bearer ")) return json({ error: "Unauthorized" }, 401);
    const url = Deno.env.get("SUPABASE_URL")!;
    const anon = Deno.env.get("SUPABASE_ANON_KEY")!;
    const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const token = auth.slice(7);
    const userClient = createClient(url, anon, { global: { headers: { Authorization: auth } } });
    const { data: userResult, error: userError } = await userClient.auth.getUser(token);
    if (userError || !userResult.user) return json({ error: "Unauthorized" }, 401);
    const svc = createClient(url, service);
    const { data: isGlobalAdmin, error: roleError } = await svc.rpc("has_role", { _user_id: userResult.user.id, _role: "super_admin" });
    if (roleError) throw roleError;
    if (!isGlobalAdmin) return json({ error: "Only a Global Admin can change departmental Gmail acknowledgements." }, 403);
    const body = await req.json().catch(() => ({}));
    const mailboxEmail = String(body.mailboxEmail || "").trim().toLowerCase();
    if (!mailboxEmail) return json({ error: "mailboxEmail is required" }, 400);
    const { data: allowed, error: accessError } = await svc.rpc("user_mailbox_access", { _user_id: userResult.user.id, _mailbox_email: mailboxEmail, _provider: "gmail" });
    if (accessError) throw accessError;
    if (!allowed) return json({ error: "Mailbox access denied" }, 403);
    const { data: assignments, error: assignmentError } = await svc.from("admin_mailboxes").select("id")
      .eq("mailbox_email", mailboxEmail).eq("mailbox_provider", "gmail").eq("status", "active");
    if (assignmentError) throw assignmentError;
    if (!assignments?.length) return json({ error: "No active Gmail mailbox assignment exists." }, 404);
    const { data: rows, error: connectionError } = await svc.from("gmail_oauth_tokens")
      .select("id,gmail_auto_ack_enabled,gmail_granted_scopes,gmail_history_cursor,gmail_auto_ack_last_error")
      .eq("email", mailboxEmail).eq("is_active", true).in("mailbox_id", assignments.map((x: any) => x.id));
    if (connectionError) throw connectionError;
    const connection = rows?.[0];
    if (!connection) return json({ error: "Connect Gmail before configuring acknowledgements." }, 409);
    if (typeof body.enabled === "boolean") {
      if (body.enabled && (!(connection.gmail_granted_scopes || []).includes("https://www.googleapis.com/auth/gmail.send") || !connection.gmail_history_cursor)) {
        return json({ error: "Reconnect Gmail and approve the Gmail send permission before enabling acknowledgements." }, 409);
      }
      const { error } = await svc.from("gmail_oauth_tokens").update({
        gmail_auto_ack_enabled: body.enabled, gmail_auto_ack_last_error: null, updated_at: new Date().toISOString(),
      }).eq("id", connection.id);
      if (error) throw error;
      connection.gmail_auto_ack_enabled = body.enabled;
      connection.gmail_auto_ack_last_error = null;
    }
    return json({ success: true, enabled: Boolean(connection.gmail_auto_ack_enabled), lastError: connection.gmail_auto_ack_last_error || null });
  } catch (error) {
    console.error("gmail-auto-ack-settings", error);
    return json({ error: "Unable to update Gmail acknowledgement settings." }, 500);
  }
});