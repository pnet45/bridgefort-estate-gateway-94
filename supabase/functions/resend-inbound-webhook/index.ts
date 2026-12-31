import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { isFreshWebhookTimestamp, readBodyWithLimit, verifySvixSignature } from "../_shared/webhookSecurity.ts";
import { collectResendAddresses, matchAssignedResendMailbox } from "../_shared/resend-recipient.ts";
import { bridgefortEmail } from "../_shared/email-template.ts";

// ─────────────────────────────────────────────────────────────────────────
// WHY INBOUND MAIL WASN'T ARRIVING — the full picture
//
// Getting mail INTO Resend at all requires three things to be true, in
// order, before a single line of application code ever runs:
//
//   1. MX records. Resend only receives mail for domains/subdomains that
//      have an MX record pointing at Resend's mail servers (Dashboard →
//      Domains → your domain → Receiving, or Dashboard → Emails → Receiving
//      for the exact record to add). Without this, mail sent to your
//      address never reaches Resend in the first place — nothing on our
//      side, no webhook, no API, can "catch" mail that was never routed
//      there. This is almost certainly the actual blocker if mail still
//      isn't showing up after the previous fix.
//   2. A registered webhook endpoint (Dashboard → Webhooks → Add Endpoint →
//      event `email.received`, pointed at this function's URL). Resend has
//      no bulk "list received emails" API — receiving is push-only.
//   3. RESEND_WEBHOOK_SECRET set as a Supabase secret, so this function can
//      verify the request really came from Resend.
//
// Once mail is actually routed to Resend and the webhook is registered,
// THIS function does the rest: verifies the webhook, fetches the full email
// body, downloads every attachment and stores it in Supabase Storage (so
// download links don't expire the way Resend's own signed URLs do after an
// hour), and inserts everything into admin_emails, which the inbox UI
// already renders and subscribes to in real time.
// ─────────────────────────────────────────────────────────────────────────

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, svix-id, svix-timestamp, svix-signature',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};


serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }
  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Method not allowed' }), {
      status: 405,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }

  try {
    const rawBody = await readBodyWithLimit(req);

    const webhookSecret = Deno.env.get('RESEND_WEBHOOK_SECRET');
    const svixId = req.headers.get('svix-id') || '';
    const svixTimestamp = req.headers.get('svix-timestamp') || '';
    const svixSignature = req.headers.get('svix-signature') || '';

    if (!webhookSecret) {
      console.error('RESEND_WEBHOOK_SECRET is not configured');
      return new Response(JSON.stringify({ error: 'Webhook authentication is not configured' }), {
        status: 503,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (!svixId || !svixTimestamp || !svixSignature) {
      return new Response(JSON.stringify({ error: 'Missing Svix signature headers' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (!isFreshWebhookTimestamp(svixTimestamp)) {
      return new Response(JSON.stringify({ error: 'Stale webhook timestamp' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const valid = await verifySvixSignature(rawBody, svixId, svixTimestamp, svixSignature, webhookSecret);
    if (!valid) {
      console.error('Resend webhook signature verification failed');
      return new Response(JSON.stringify({ error: 'Invalid signature' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const event = JSON.parse(rawBody);
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const supabase = createClient(supabaseUrl, serviceKey);

    const deliveryTypes = new Set([
      'email.sent', 'email.delivered', 'email.delivery_delayed',
      'email.bounced', 'email.complained', 'email.opened',
      'email.clicked', 'email.failed', 'email.suppressed'
    ]);

    if (deliveryTypes.has(event?.type)) {
      const providerEventId = svixId;
      const providerMessageId = event?.data?.email_id || event?.data?.id || null;

      const { error: insertError } = await supabase.from('email_delivery_webhook_events').insert({
        provider: 'resend',
        provider_event_id: providerEventId,
        event_type: event.type,
        provider_message_id: providerMessageId,
        payload: event,
        received_at: new Date().toISOString(),
      });

      if (insertError && insertError.code !== '23505') {
        console.error('Failed to record Resend delivery webhook:', insertError);
        return new Response(JSON.stringify({ error: 'Failed to record webhook event' }), {
          status: 500,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      if (!providerMessageId) {
        return new Response(JSON.stringify({ received: true, recorded: true, matched: false }), {
          status: 200,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      const statusMap: Record<string, string> = {
        'email.sent': 'sent',
        'email.delivered': 'delivered',
        'email.delivery_delayed': 'delayed',
        'email.bounced': 'bounced',
        'email.complained': 'complained',
        'email.opened': 'delivered',
        'email.clicked': 'delivered',
        'email.failed': 'failed',
        'email.suppressed': 'suppressed',
      };
      const nextStatus = statusMap[event.type];

      const patch: Record<string, unknown> = {
        last_provider_event_type: event.type,
        updated_at: new Date().toISOString(),
      };
      if (nextStatus) patch.status = nextStatus;
      if (event.type === 'email.delivered') patch.delivered_at = new Date().toISOString();
      if (event.type === 'email.delivery_delayed') patch.delayed_at = new Date().toISOString();
      if (event.type === 'email.bounced') { patch.bounced_at = new Date().toISOString(); patch.retryable = false; }
      if (event.type === 'email.complained') { patch.complained_at = new Date().toISOString(); patch.retryable = false; }
      if (event.type === 'email.opened') patch.opened_at = new Date().toISOString();
      if (event.type === 'email.clicked') patch.clicked_at = new Date().toISOString();
      if (event.type === 'email.failed') { patch.error_message = event?.data?.failure_reason || event?.data?.reason || 'Resend reported email.failed'; patch.retryable = true; }
      if (event.type === 'email.suppressed') { patch.retryable = false; }

      const { error: updateError } = await supabase
        .from('email_delivery_events')
        .update(patch)
        .eq('provider', 'resend')
        .eq('provider_message_id', providerMessageId);

      if (updateError) {
        console.error('Failed to update email delivery ledger:', updateError);
        return new Response(JSON.stringify({ error: 'Failed to update delivery ledger' }), {
          status: 500,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      await supabase.from('email_delivery_webhook_events')
        .update({ processed_at: new Date().toISOString(), processing_error: null })
        .eq('provider', 'resend')
        .eq('provider_event_id', providerEventId);

      return new Response(JSON.stringify({ received: true, recorded: true, matched: true }), {
        status: 200,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (event?.type !== 'email.received') {
      return new Response(JSON.stringify({ received: true, ignored: event?.type }), {
        status: 200,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const emailId = event.data?.email_id;
    if (!emailId) {
      return new Response(JSON.stringify({ error: 'Missing email_id in webhook payload' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const { data: existing } = await supabase
      .from('admin_emails')
      .select('id')
      .eq('external_ref', emailId)
      .maybeSingle();
    if (existing) {
      return new Response(JSON.stringify({ received: true, duplicate: true }), {
        status: 200,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const RESEND_API_KEY = Deno.env.get('RESEND_API_KEY');
    if (!RESEND_API_KEY) {
      throw new Error('RESEND_API_KEY is required to verify and process inbound mailbox recipients.');
    }
    let subject = event.data?.subject || '(No Subject)';
    let from = event.data?.from || '';
    let to: unknown = event.data?.to || '';
    let text = '';
    let html: string | undefined;
    let attachmentMeta: any[] = event.data?.attachments || [];
    let receivedFor: unknown = event.data?.received_for || [];
    let emailHeaders: Record<string, string> = event.data?.headers || {};
    const createdAt = event.data?.created_at || event.created_at || new Date().toISOString();

    {
      // Full body — GET /emails/receiving/{id}
      try {
        const detailResp = await fetch(`https://api.resend.com/emails/receiving/${emailId}`, {
          headers: { Authorization: `Bearer ${RESEND_API_KEY}` },
        });
        if (detailResp.ok) {
          const detail = await detailResp.json();
          subject = detail.subject || subject;
          from = detail.from || from;
          to = detail.to || to;
          receivedFor = detail.received_for || receivedFor;
          text = detail.text || '';
          html = detail.html || undefined;
          if (Array.isArray(detail.attachments)) attachmentMeta = detail.attachments;
          if (detail.headers && typeof detail.headers === 'object') emailHeaders = detail.headers;
        } else {
          console.error('Failed to fetch full inbound email body:', detailResp.status, await detailResp.text());
        }
      } catch (fetchErr) {
        console.error('Error fetching inbound email detail:', fetchErr);
      }

      // Resend is the inbound transport. Resolve against every active
      // departmental mailbox assignment, regardless of the mailbox's outbound
      // provider. The exact recipient address is still required.
      const { data: assignedMailboxes, error: mailboxLookupError } = await supabase
        .from('admin_mailboxes')
        .select('mailbox_email')
        .eq('status', 'active');
      if (mailboxLookupError) throw new Error('Unable to verify active mailbox assignments.');
      const recipients = collectResendAddresses(
        receivedFor,
        to,
        event.data?.received_for,
        event.data?.to,
      );
      const accountEmail = matchAssignedResendMailbox(
        recipients,
        (assignedMailboxes || []).map((row: any) => String(row.mailbox_email || '')),
      );

      // Persist a small inbound-event audit record before deciding whether the
      // message has an active destination. Unmatched mail is not exposed in an
      // inbox, but it is no longer silently discarded.
      const { data: existingWebhookEvent, error: existingWebhookEventError } = await supabase
        .from('email_delivery_webhook_events')
        .select('id,processed_at')
        .eq('provider', 'resend')
        .eq('provider_event_id', svixId)
        .maybeSingle();
      if (existingWebhookEventError) throw existingWebhookEventError;
      if (existingWebhookEvent?.processed_at) {
        return new Response(JSON.stringify({ received: true, duplicate: true }), {
          status: 200,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }
      const auditPayload = {
        event_type: 'email.received',
        email_id: emailId,
        recipients,
        sender: String(from || ''),
        subject: String(subject || '(No Subject)'),
      };
      const { error: auditError } = await supabase.from('email_delivery_webhook_events').upsert({
        provider: 'resend',
        provider_event_id: svixId,
        event_type: 'email.received',
        provider_message_id: emailId,
        payload: auditPayload,
        received_at: createdAt || new Date().toISOString(),
        processing_error: accountEmail ? null : 'No active mailbox assignment matched the inbound recipient',
      }, { onConflict: 'provider,provider_event_id' });
      if (auditError) throw new Error('Inbound webhook audit record could not be saved.');

      if (!accountEmail) {
        console.warn('Ignoring Resend inbound email because no recipient matches an active assigned mailbox.', {
          emailId,
          recipientCount: recipients.length,
        });
        return new Response(JSON.stringify({ received: true, ignored: 'no_active_assigned_mailbox', audited: true }), {
          status: 200,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }
      // Persist only the authorized mailbox address, never a generic fallback.
      to = accountEmail;

      // Attachments — GET /emails/receiving/{id}/attachments (gives download_url,
      // valid for 1 hour, so we pull each one down and re-host it in Storage).
      if (attachmentMeta.length > 0) {
        try {
          const attResp = await fetch(`https://api.resend.com/emails/receiving/${emailId}/attachments`, {
            headers: { Authorization: `Bearer ${RESEND_API_KEY}` },
          });
          if (attResp.ok) {
            const attJson = await attResp.json();
            const attachmentsWithUrls: any[] = Array.isArray(attJson) ? attJson : (attJson?.data || []);
            const stored: any[] = [];

            for (const att of attachmentsWithUrls) {
              try {
                if (!att.download_url) continue;
                const fileResp = await fetch(att.download_url);
                if (!fileResp.ok) {
                  console.error('Failed to download attachment', att.filename, fileResp.status);
                  continue;
                }
                const fileBuffer = new Uint8Array(await fileResp.arrayBuffer());
                const storagePath = `${emailId}/${att.id}-${att.filename || 'attachment'}`;

                const { error: uploadError } = await supabase.storage
                  .from('email-attachments')
                  .upload(storagePath, fileBuffer, {
                    contentType: att.content_type || 'application/octet-stream',
                    upsert: true,
                  });

                if (uploadError) {
                  console.error('Error uploading attachment to storage:', uploadError);
                  continue;
                }

                // The bucket is private — never store a public URL. Admins
                // fetch these through short-lived signed URLs instead.
                stored.push({
                  id: att.id,
                  filename: att.filename || 'attachment',
                  content_type: att.content_type || 'application/octet-stream',
                  content_disposition: att.content_disposition,
                  size: fileBuffer.byteLength,
                  storage_path: storagePath,
                });
              } catch (attErr) {
                console.error('Error processing attachment', att?.filename, attErr);
              }
            }
            attachmentMeta = stored;
          } else {
            console.error('Failed to list attachments:', attResp.status, await attResp.text());
          }
        } catch (attListErr) {
          console.error('Error fetching attachment list:', attListErr);
        }
      }
    }

    const fromName = typeof from === 'string' ? from : Array.isArray(from) ? from[0] : String(from || '');

    const { error: insertError } = await supabase.from('admin_emails').insert({
      from_email: fromName,
      from_name: fromName,
      to_email: String(to),
      account_email: String(to),
      to_name: 'Admin',
      subject,
      body: text || html || '',
      html,
      folder: 'inbox',
      source: 'resend',
      external_ref: emailId,
      attachments: attachmentMeta,
      created_at: createdAt,
      updated_at: createdAt,
    });

    if (insertError) {
      console.error('Error inserting inbound email:', insertError);
      return new Response(JSON.stringify({ error: insertError.message }), {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const { error: auditProcessedError } = await supabase.from('email_delivery_webhook_events')
      .update({ processed_at: new Date().toISOString(), processing_error: null })
      .eq('provider', 'resend')
      .eq('provider_event_id', svixId);
    if (auditProcessedError) {
      console.error('Inbound webhook was stored but its audit status could not be updated:', auditProcessedError);
    }

    // Acknowledge only after the inbound message is stored. The same Resend
    // idempotency key is used by the newer webhook handler so dual endpoint
    // delivery cannot create duplicate acknowledgements.
    const senderMatch = fromName.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i);
    const senderEmail = (senderMatch?.[0] || '').trim().toLowerCase();
    const senderLocalPart = senderEmail.split('@')[0] || '';
    const headerValue = (name: string) => Object.entries(emailHeaders)
      .find(([key]) => key.toLowerCase() === name.toLowerCase())?.[1] || '';
    const autoSubmitted = String(headerValue('auto-submitted')).toLowerCase();
    const bridgefortAutoReply = String(headerValue('x-bridgefort-auto-reply')).toLowerCase();
    const automated = (autoSubmitted !== '' && autoSubmitted !== 'no')
      || bridgefortAutoReply.length > 0
      || /^(no[-_.]?reply|do[-_.]?not[-_.]?reply|mailer[-_.]?daemon|postmaster|bounce|notifications?)$/i.test(senderLocalPart);
    // Fail closed: departmental acknowledgements are OFF unless an administrator
    // explicitly sets DEPARTMENT_AUTO_REPLY_ENABLED=true in Supabase secrets.
    if (Deno.env.get('DEPARTMENT_AUTO_REPLY_ENABLED') === 'true'
      && !automated && senderEmail.includes('@') && senderEmail !== String(to).toLowerCase()) {
      const textBody = 'Thank you for contacting Bridgefort Homes Development Ltd. We have received your email and our team is currently reviewing your message. We will get back to you within the next 24 hours.\n\nKind regards,\nBridgefort Homes Development Ltd';
      const htmlBody = bridgefortEmail("<p>Thank you for contacting <strong>Bridgefort Homes Development Ltd.</strong></p><p>We have received your email and our team is currently reviewing your message. We will get back to you within the next 24 hours.</p><p>Kind regards,<br><strong>Bridgefort Homes Development Ltd.</strong></p>", { preheader: "We have received your message", ctaLabel: "Explore Our Properties" });
      try {
        const acknowledgement = await fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers: {
            Authorization: 'Bearer ' + RESEND_API_KEY,
            'Content-Type': 'application/json',
            'Idempotency-Key': 'bridgefort-inbound-ack-' + emailId,
          },
          body: JSON.stringify({
            from: 'Bridgefort Homes Development Ltd <' + String(to) + '>',
            to: [senderEmail],
            reply_to: String(to),
            subject: 'We have received your message',
            text: textBody,
            html: htmlBody,
            headers: {
              'X-Bridgefort-Auto-Reply': 'departmental-inbound-acknowledgement',
              'Auto-Submitted': 'auto-replied',
              'X-Auto-Response-Suppress': 'All',
            },
          }),
        });
        if (!acknowledgement.ok) {
          console.warn('Departmental acknowledgement was not sent:', acknowledgement.status, (await acknowledgement.text()).slice(0, 400));
        }
      } catch (ackError) {
        console.warn('Departmental acknowledgement failed without affecting inbox storage:', ackError);
      }
    }

    return new Response(JSON.stringify({ received: true, inserted: true, attachments: attachmentMeta.length }), {
      status: 200,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  } catch (error: unknown) {
    console.error('Error in resend-inbound-webhook:', error);
    const message = error instanceof Error ? error.message : 'Unknown error';
    const status = message === 'Webhook payload too large' ? 413 : 500;
    return new Response(JSON.stringify({ error: message }), {
      status,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
