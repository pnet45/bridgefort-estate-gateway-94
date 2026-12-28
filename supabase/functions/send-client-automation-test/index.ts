import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.0";
import { Resend } from "https://esm.sh/resend@2.0.0";
import { bridgefortEmail } from "../_shared/email-template.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-supabase-api-version",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Max-Age": "86400",
};
const json = (value: unknown, status = 200) =>
  new Response(JSON.stringify(value), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
const esc = (value: unknown) => String(value ?? "")
  .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
  .replace(/"/g, "&quot;").replace(/'/g, "&#039;");
const replaceVars = (value: string, vars: Record<string, string>, html = false) => {
  let result = value || "";
  for (const [key, raw] of Object.entries(vars)) {
    result = result.split(`{{${key}}}`).join(html ? esc(raw) : raw);
  }
  return result;
};
const plainText = (html: string) => html
  .replace(/<style[\s\S]*?<\/style>/gi, " ")
  .replace(/<[^>]+>/g, " ")
  .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&")
  .replace(/&lt;/g, "<").replace(/&gt;/g, ">")
  .replace(/&#039;/g, "'").replace(/&quot;/g, '"')
  .replace(/\s+/g, " ").trim();

const FROM = "Bridgefort Homes Development Ltd. <info@bridgeforthomes.com>";
const WEBSITE = "https://www.bridgeforthomes.com";
const LOGIN = `${WEBSITE}/login`;

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  try {
    const authorization = req.headers.get("Authorization") || "";
    if (!authorization.startsWith("Bearer ")) return json({ error: "Unauthorized" }, 401);

    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    const resendKey = Deno.env.get("RESEND_API_KEY");
    if (!supabaseUrl || !anonKey || !serviceRoleKey || !resendKey) {
      console.error("Client automation test mail is missing a required server secret.");
      return json({ error: "Email service is temporarily unavailable. Please contact IT Support." }, 500);
    }

    const token = authorization.slice("Bearer ".length);
    const authenticated = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authorization } },
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: authData, error: authError } = await authenticated.auth.getUser(token);
    const user = authData?.user;
    if (authError || !user?.id || !user.email) return json({ error: "Your authenticated account must have a valid email address." }, 401);

    const { data: permitted, error: permissionError } = await authenticated.rpc(
      "admin_has_permission",
      { _permission: "admin:view_email_center", _user_id: user.id },
    );
    if (permissionError) {
      console.error("Client automation test permission check failed:", permissionError.message);
      return json({ error: "Unable to verify your email-center permission." }, 403);
    }
    if (permitted !== true) return json({ error: "You do not have permission to test client automations." }, 403);

    const service = createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const payload = await req.json().catch(() => ({}));
    const campaignKey = String(payload?.campaign_key || "");
    if (!campaignKey) return json({ error: "A campaign key is required." }, 400);

    const { data: campaign, error: campaignError } = await service
      .from("crm_automation_campaigns")
      .select("campaign_key,subject,body")
      .eq("campaign_key", campaignKey)
      .maybeSingle();
    if (campaignError) {
      console.error("Client automation campaign lookup failed:", campaignError.message);
      return json({ error: "Unable to load the selected email template." }, 500);
    }
    if (!campaign) return json({ error: "Campaign not found." }, 404);

    const today = new Intl.DateTimeFormat("en-NG", {
      day: "numeric", month: "long", year: "numeric", timeZone: "Africa/Lagos",
    }).format(new Date());
    const vars: Record<string, string> = {
      name: user.user_metadata?.full_name || user.user_metadata?.name || "Bridgefort Test Recipient",
      email: user.email,
      date: today,
      year: String(new Date().getFullYear() + 1),
      previous_year: String(new Date().getFullYear()),
      last_login_date: today,
      login_url: LOGIN,
      website: WEBSITE,
      balance: "₦250,000",
      amount_due: "₦250,000",
      property_name: "Sample Bridgefort Property",
      plot_id: "TEST-PLOT-001",
      estate_name: "Precious Gardens Estate (sample preview)",
      expiry_date: new Intl.DateTimeFormat("en-NG", { dateStyle: "medium", timeZone: "Africa/Lagos" })
        .format(new Date(Date.now() + 30 * 86400000)),
      completion_percentage: "75",
      status: "Allocated",
      allocation_date: today,
      possession_date: today,
      notes: "This is sample preview information only.",
      allocation_letter_url: WEBSITE,
    };

    const subject = replaceVars(campaign.subject || "Bridgefort Homes Client Update", vars).trim();
    const rawBody = campaign.body || "Dear {{name}},";
    const body = replaceVars(rawBody, vars, true);
    let html: string;
    let text: string;

    if (campaignKey === "development_fee_notice") {
      // The stored Development Fee body is already a complete HTML-fragment template.
      // Keep its card/button styling intact and wrap it in the shared Bridgefort brand shell.
      html = bridgefortEmail(
        `<div style="font-size:15px;line-height:1.75;color:#30283a">${body}</div>`,
        {
          preheader: "Test preview of the Bridgefort Homes Development Fee and estate development notice.",
          tagline: "IMPORTANT CLIENT NOTICE",
          footerSlogan: "Bringing your dream home.",
          showCta: false,
        },
      );
      text = plainText(body);
    } else {
      const genericBody = replaceVars(rawBody, vars, true).replace(/\\n/g, "<br/>");
      const content = `<div style="border:1px solid #EADCF6;border-radius:12px;padding:10px 14px;margin-bottom:22px;background:#FAF7FD;color:#5B2A86;font-size:12px;font-weight:700">TEST EMAIL — This message was sent only to you for preview/testing.</div><p>Dear <strong>${esc(vars.name)}</strong>,</p><div>${genericBody}</div><p>Warm regards,<br><strong>Bridgefort Homes Family</strong></p>`;
      html = bridgefortEmail(content, {
        preheader: subject,
        tagline: "CLIENT COMMUNICATION PREVIEW",
        footerSlogan: "Bringing your dream home.",
        showCta: false,
      });
      text = `TEST EMAIL — This message was sent only to you for preview/testing.\n\nDear ${vars.name},\n\n${plainText(genericBody)}`;
    }

    const resend = new Resend(resendKey);
    const { data, error } = await resend.emails.send({
      from: FROM,
      to: [user.email],
      subject: `[TEST] ${subject}`,
      html,
      text,
    });
    if (error) {
      console.error("Resend rejected client automation test email:", error.message);
      return json({ success: false, error: error.message || "Test email failed." }, 502);
    }

    return json({
      success: true,
      recipient: user.email,
      subject: `[TEST] ${subject}`,
      resend_id: data?.id || null,
    });
  } catch (error) {
    console.error("Client automation test email failed:", error);
    return json({ success: false, error: "The test email could not be sent. Please try again or contact IT Support." }, 500);
  }
});
