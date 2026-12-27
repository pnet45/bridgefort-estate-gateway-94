-- Increase the pg_net request timeout for mailbox-scoped Gmail sync requests.
-- Edge Functions may take longer than pg_net's 5-second default even when they
-- complete successfully. Preserve the existing owner-scoped mailbox selection,
-- quota cooldown checks, credentials, request body, and scheduler cadence.

create or replace function bridgefort_private.schedule_active_gmail_mailbox_syncs()
returns integer
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_cron_token text;
  v_gateway_key text;
  v_mailbox record;
  v_queued integer := 0;
begin
  select
    max(ds.decrypted_secret) filter (where ds.name = 'gmail_sync_service_role_key'),
    max(ds.decrypted_secret) filter (where ds.name = 'gmail_sync_gateway_api_key')
    into v_cron_token, v_gateway_key
    from vault.decrypted_secrets ds
   where ds.name in ('gmail_sync_service_role_key', 'gmail_sync_gateway_api_key');

  if coalesce(v_cron_token, '') = '' then
    raise exception 'gmail_sync_service_role_key is missing from Supabase Vault';
  end if;
  if coalesce(v_gateway_key, '') = '' then
    raise exception 'gmail_sync_gateway_api_key is missing from Supabase Vault';
  end if;

  for v_mailbox in
    select distinct on (m.user_id, lower(m.mailbox_email), lower(t.google_account_email))
      m.id as mailbox_id,
      lower(btrim(m.mailbox_email)) as mailbox_email,
      lower(btrim(t.google_account_email)) as google_account_email
    from public.admin_mailboxes m
    join public.gmail_oauth_tokens t
      on t.mailbox_id = m.id
     and lower(t.email) = lower(m.mailbox_email)
     and t.is_active is true
    where lower(m.mailbox_provider) = 'gmail'
      and m.status = 'active'
      and nullif(btrim(t.google_account_email), '') is not null
      and not exists (
        select 1
        from bridgefort_private.gmail_sync_throttle throttle
        where throttle.owner_user_id = m.user_id
          and lower(throttle.google_account_email) = lower(t.google_account_email)
          and (throttle.cooldown_until > now() or throttle.lock_until > now())
      )
    order by m.user_id, lower(m.mailbox_email), lower(t.google_account_email), m.id
  loop
    perform net.http_post(
      url := 'https://xyvspvtdaacqfmfocvhw.supabase.co/functions/v1/gmail-sync-to-db',
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'apikey', v_gateway_key,
        'Authorization', 'Bearer ' || v_gateway_key,
        'x-bridgefort-cron-key', v_cron_token
      ),
      body := jsonb_build_object(
        'maxPerLabel', 25,
        'mailboxEmail', v_mailbox.mailbox_email,
        'mailboxId', v_mailbox.mailbox_id,
        'googleAccountEmail', v_mailbox.google_account_email
      ),
      timeout_milliseconds := 15000
    );
    v_queued := v_queued + 1;
  end loop;

  return v_queued;
end;
$function$;

comment on function bridgefort_private.schedule_active_gmail_mailbox_syncs() is
  'Internal cron entry point. Queues owner-scoped Gmail sync requests with a 15-second pg_net HTTP timeout.';
