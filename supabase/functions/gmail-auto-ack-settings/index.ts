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
    const { data: isGlobalAdmin, error: roleError } = await svc.rpc("is_global_admin", { _user_id: userResult.user.id });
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
      .select("id,connected_by,gmail_auto_ack_enabled,gmail_auto_ack_subject,gmail_auto_ack_body,gmail_granted_scopes,gmail_history_cursor,gmail_auto_ack_last_error")
      .eq("email", mailboxEmail).eq("connected_by", userResult.user.id).eq("is_active", true).in("mailbox_id", assignments.map((x: any) => x.id));
    if (connectionError) throw connectionError;
    const connection = rows?.[0];
    if (!connection) return json({ error: "No Gmail connection owned by your administrator account is available for this mailbox. Google account settings remain private to their owner." }, 403);
    const updates: Record<string, unknown> = {};
    if (typeof body.subject === "string") {
      const subject = body.subject.trim();
      if (!subject || subject.length > 180 || /[\r\n]/.test(subject)) return json({ error: "Subject must be 1–180 characters on one line." }, 400);
      updates.gmail_auto_ack_subject = subject;
    }
    if (typeof body.message === "string") {
      const message = body.message.trim();
      if (!message || message.length > 5000) return json({ error: "Message must be 1–5,000 characters." }, 400);
      updates.gmail_auto_ack_body = message;
    }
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
    if (Object.keys(updates).length) {
      updates.updated_at = new Date().toISOString();
      const { error } = await svc.from("gmail_oauth_tokens").update(updates).eq("id", connection.id);
      if (error) throw error;
      Object.assign(connection, updates);
    }
    return json({
      success: true,
      enabled: Boolean(connection.gmail_auto_ack_enabled),
      subject: connection.gmail_auto_ack_subject || "We have received your message",
      message: connection.gmail_auto_ack_body || "Thank you for contacting Bridgefort Homes Development Ltd.\\n\\nWe appreciate your message and confirm that it has been received. Our team is currently reviewing your enquiry and will get back to you within 24 hours.\\n\\nKind regards,\\nBridgefort Homes Development Ltd",
      lastError: connection.gmail_auto_ack_last_error || null,
    });
  } catch (error) {
    console.error("gmail-auto-ack-settings", error);
    return json({ error: "Unable to update Gmail acknowledgement settings." }, 500);
  }
});