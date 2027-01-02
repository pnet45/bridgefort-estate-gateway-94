import { bridgefortEmail } from "../_shared/email-template.ts";
import { sendTrackedEmail } from "../_shared/email-delivery.ts";
import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.0";
import { Resend } from "https://esm.sh/resend@2.0.0";
import { appendMarketingUnsubscribe, buildMarketingUnsubscribeUrl, createMarketingUnsubscribeToken, marketingUnsubscribeHeaders, marketingUnsubscribeText } from "../_shared/marketing-email.ts";

const resend = new Resend(Deno.env.get("RESEND_API_KEY"));
const corsHeaders = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };

interface EmailRequest { to: string; subject: string; html: string; text?: string; fromMailbox?: string; fromName?: string; cc?: string; bcc?: string; eventKey?: string; emailType?: "marketing" | "transactional"; }
const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const parseRecipients = (value?: string) => (value || "").split(/[,\n;]+/).map(v => v.trim()).filter(Boolean);
const validRecipients = (items: string[]) => items.every(email => emailRegex.test(email));

const htmlToText = (html: string) => html
  .replace(/<style[\s\S]*?<\/style>/gi, " ").replace(/<script[\s\S]*?<\/script>/gi, " ")
  .replace(/<br\s*\/?>/gi, "\n").replace(/<\/(p|div|li|h[1-6])>/gi, "\n")
  .replace(/<[^>]+>/g, " ").replace(/&nbsp;/gi, " ").replace(/&amp;/gi, "&")
  .replace(/&lt;/gi, "<").replace(/&gt;/gi, ">").replace(/[ \t]+\n/g, "\n").trim();

serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader?.startsWith("Bearer ")) throw Object.assign(new Error("Unauthorized"), { status: 401 });

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
    const userClient = createClient(supabaseUrl, supabaseAnonKey, { global: { headers: { Authorization: authHeader } } });
    const token = authHeader.slice(7);
    const { data: userData, error: userError } = await userClient.auth.getUser(token);
    if (userError || !userData?.user) throw Object.assign(new Error("Unauthorized"), { status: 401 });

    const serviceClient = createClient(supabaseUrl, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const { data: isAdmin } = await serviceClient.rpc("has_role", { _user_id: userData.user.id, _role: "admin" });
    if (!isAdmin) throw Object.assign(new Error("Forbidden: admin access required"), { status: 403 });

    const { to, subject, html, text, fromMailbox, fromName, cc, bcc, eventKey, emailType = "transactional" }: EmailRequest = await req.json();
    if (!to?.trim() || !subject?.trim() || !html?.trim()) throw new Error("Missing required fields: to, subject, html");

    const toRecipients = parseRecipients(to);
    const ccRecipients = parseRecipients(cc);
    const bccRecipients = parseRecipients(bcc);
    if (emailType !== "marketing" && emailType !== "transactional") throw new Error("Invalid email category");
    if (!toRecipients.length || !validRecipients(toRecipients)) throw new Error("Invalid recipient email address");
    if (emailType === "marketing" && (toRecipients.length !== 1 || ccRecipients.length || bccRecipients.length)) {
      throw new Error("Marketing emails must be sent to one recipient at a time without Cc or Bcc");
    }
    if (!validRecipients(ccRecipients)) throw new Error("Invalid Cc recipient email address");
    if (!validRecipients(bccRecipients)) throw new Error("Invalid Bcc recipient email address");

    const targetMailbox = (fromMailbox || "info@bridgeforthomes.com").trim().toLowerCase();
    if (!emailRegex.test(targetMailbox)) throw new Error("Invalid from mailbox address");
    const { data: authorized, error: mailboxError } = await serviceClient.rpc("user_mailbox_access", {
      _user_id: userData.user.id, _mailbox_email: targetMailbox, _provider: "resend"
    });
    if (mailboxError || !authorized) throw Object.assign(new Error("Forbidden: mailbox access denied"), { status: 403 });

    const senderDisplayName = fromName || "Bridgefort Homes Development Ltd";
    const recipientEmail = toRecipients[0].trim().toLowerCase();
    let recipientUserId: string | null = null;
    let finalHtml = bridgefortEmail(html);
    let finalText = text?.trim() || htmlToText(html) || " ";
    let unsubscribeHeaders: Record<string, string> = {};

    if (emailType === "marketing") {
      const { data: suppression, error: suppressionError } = await serviceClient
        .from("marketing_email_suppressions").select("email").eq("email", recipientEmail).maybeSingle();
      if (suppressionError) throw suppressionError;
      if (suppression) {
        return new Response(JSON.stringify({ success: true, skipped: true, reason: "recipient_unsubscribed" }), {
          status: 200, headers: { "Content-Type": "application/json", ...corsHeaders },
        });
      }

      const [inactiveSubscriber, inactiveSubscription] = await Promise.all([
        serviceClient.from("newsletter_subscribers").select("id").ilike("email", recipientEmail).eq("is_active", false).limit(1),
        serviceClient.from("newsletter_subscriptions").select("id").ilike("email", recipientEmail).eq("is_active", false).limit(1),
      ]);
      if (inactiveSubscriber.error || inactiveSubscription.error) throw inactiveSubscriber.error || inactiveSubscription.error;
      if ((inactiveSubscriber.data || []).length || (inactiveSubscription.data || []).length) {
        return new Response(JSON.stringify({ success: true, skipped: true, reason: "newsletter_unsubscribed" }), {
          status: 200, headers: { "Content-Type": "application/json", ...corsHeaders },
        });
      }

      let matchedUser: any = null;
      for (let page = 1; page <= 100; page++) {
        const { data, error } = await serviceClient.auth.admin.listUsers({ page, perPage: 1000 });
        if (error) throw error;
        const users = data?.users || [];
        matchedUser = users.find((candidate) => String(candidate.email || "").trim().toLowerCase() === recipientEmail) || null;
        if (matchedUser || users.length < 1000) break;
      }
      if (matchedUser) {
        recipientUserId = matchedUser.id;
        const { data: preference, error: preferenceError } = await serviceClient.from("email_preferences")
          .select("marketing_enabled").eq("user_id", matchedUser.id).maybeSingle();
        if (preferenceError) throw preferenceError;
        if (preference?.marketing_enabled === false) {
          return new Response(JSON.stringify({ success: true, skipped: true, reason: "recipient_opted_out" }), {
            status: 200, headers: { "Content-Type": "application/json", ...corsHeaders },
          });
        }
      }

      const { token, tokenHash } = await createMarketingUnsubscribeToken();
      const { error: tokenError } = await serviceClient.from("marketing_email_unsubscribe_tokens").insert({
        token_hash: tokenHash, email: recipientEmail, created_at: new Date().toISOString(),
      });
      if (tokenError) throw tokenError;
      const unsubscribeUrl = buildMarketingUnsubscribeUrl(supabaseUrl, token);
      finalHtml = appendMarketingUnsubscribe(finalHtml, unsubscribeUrl);
      finalText = finalText + "\n\n" + marketingUnsubscribeText(unsubscribeUrl);
      unsubscribeHeaders = marketingUnsubscribeHeaders(unsubscribeUrl);
    }
    const digest = await crypto.subtle.digest(
      "SHA-256",
      new TextEncoder().encode(`${toRecipients.join(",")}|${subject.trim()}|${html}|${Math.floor(Date.now() / 600000)}`),
    );
    const contentKey = Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, "0")).join("");
    const emailResponse = await sendTrackedEmail({
      supabase: serviceClient,
      resend,
      eventKey: eventKey || `manual_email:${userData.user.id}:${contentKey}`,
      recipientEmail: toRecipients[0],
      recipientUserId,
      recipientName: null,
      templateKey: "manual_email",
      sourceFunction: "send-email",
      sourceReference: userData.user.id,
      metadata: { sender_id: userData.user.id, to: toRecipients, cc: ccRecipients, bcc: bccRecipients, mailbox: targetMailbox, email_type: emailType },
      payload: {
        from: `${senderDisplayName} <${targetMailbox}>`,
        to: toRecipients,
        ...(ccRecipients.length ? { cc: ccRecipients } : {}),
        ...(bccRecipients.length ? { bcc: bccRecipients } : {}),
        subject: subject.trim(),
        html: finalHtml,
        text: finalText,
        ...(Object.keys(unsubscribeHeaders).length ? { headers: unsubscribeHeaders } : {}),
      },
    });
    if (emailResponse.error) {
      throw new Error(emailResponse.error.message || "Email could not be sent");
    }
    const providerMessageId = (emailResponse as any)?.data?.id ?? (emailResponse as any)?.id ?? null;
    if (!providerMessageId) throw new Error("The email provider did not return a message ID; delivery cannot be confirmed.");

    const { error: sentInsertError } = await serviceClient.from("admin_emails").upsert({
      sender_id: userData.user.id, from_email: targetMailbox, from_name: senderDisplayName,
      to_email: toRecipients.join(", "),
      subject: subject.trim(), body: finalText, html: finalHtml, folder: "sent", source: "resend", is_read: true,
      account_email: targetMailbox, external_ref: providerMessageId,
    }, { onConflict: "source,external_ref,gmail_scope" });
    if (sentInsertError) {
      console.error("Email was accepted by Resend but mailbox history could not be saved:", sentInsertError);
      return new Response(JSON.stringify({ success: true, saved: false, warning: "Email was accepted by the provider, but the Sent folder record could not be saved. Check the delivery monitor.", data: emailResponse }), {
        status: 200, headers: { "Content-Type": "application/json", ...corsHeaders }
      });
    }

    return new Response(JSON.stringify({ success: true, saved: true, duplicate: Boolean(emailResponse.duplicate), data: emailResponse }), {
      status: 200, headers: { "Content-Type": "application/json", ...corsHeaders }
    });
  } catch (error: any) {
    console.error("Error in send-email function:", error);
    return new Response(JSON.stringify({ success: false, error: error.message || "Email could not be sent" }), {
      status: error?.status || 500, headers: { "Content-Type": "application/json", ...corsHeaders }
    });
  }
});
