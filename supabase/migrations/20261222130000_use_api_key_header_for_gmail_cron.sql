-- Run the scheduled Gmail importer as postgres so it can read the Vault
-- credentials it needs. The previous job was created by supabase_read_only_user,
-- which cannot decrypt vault.decrypted_secrets, and it also called the importer
-- without a mailbox identity.
--
-- This private SECURITY DEFINER wrapper sends one authenticated sync request for
-- each active Gmail mailbox + Google identity pair. It never returns the secret.

-- The Vault value named gmail_sync_service_role_key is a dedicated cron
-- token, not a Supabase JWT. Verify it server-side without exposing it through
-- PostgREST. Only the service-role Edge Function client may call this RPC.
create or replace function public.is_valid_gmail_sync_cron_token(p_token text)
returns boolean
language sql
security definer
set search_path = ''
as $function$
  select exists (
    select 1
    from vault.decrypted_secrets ds
    where ds.name = 'gmail_sync_service_role_key'
      and ds.decrypted_secret = p_token
  );
$function$;

revoke all on function public.is_valid_gmail_sync_cron_token(text)
  from public, anon, authenticated;
grant execute on function public.is_valid_gmail_sync_cron_token(text)
  to service_role;

comment on function public.is_valid_gmail_sync_cron_token(text) is
  'Internal verifier for the Gmail sync cron token stored in Supabase Vault; returns only a boolean.';

create schema if not exists bridgefort_private authorization postgres;
revoke all on schema bridgefort_private from public, anon, authenticated, service_role;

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
    select
      m.id as mailbox_id,
      lower(btrim(m.mailbox_email)) as mailbox_email,
      lower(btrim(t.google_account_email)) as google_account_email
    from public.admin_mailboxes m
    join public.gmail_oauth_tokens t
      on t.mailbox_id = m.id
     and lower(t.email) = lower(m.mailbox_email)
     and t.is_active is true
    where m.mailbox_provider = 'gmail'
      and m.status = 'active'
      and nullif(btrim(m.provider_account_id), '') is not null
      and exists (
        select 1
        from unnest(regexp_split_to_array(m.provider_account_id, '[,;\n]+')) as allowed(account)
        where lower(btrim(allowed.account)) = lower(btrim(t.google_account_email))
      )
    order by lower(m.mailbox_email), lower(t.google_account_email)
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
      )
    );
    v_queued := v_queued + 1;
  end loop;

  return v_queued;
end;
$function$;

revoke all on function bridgefort_private.schedule_active_gmail_mailbox_syncs()
  from public, anon, authenticated, service_role;

comment on function bridgefort_private.schedule_active_gmail_mailbox_syncs() is
  'Internal cron entry point. Queues Gmail sync for active, explicitly assigned mailbox/Google identity pairs using the Vault cron token and publishable gateway key.';

-- Keep the legacy role-owned job untouched: Supabase reserves its owner role
-- from membership changes. This replacement job is created by the migration
-- owner (postgres), which can safely read the Vault decrypted-secrets view.
do $schedule$
begin
  if current_user <> 'postgres' then
    raise exception 'Gmail sync cron migration must run as postgres; current role is %', current_user;
  end if;

  if not exists (
    select 1 from cron.job
    where jobname = 'bridgefort-gmail-sync-active-mailboxes-v2'
      and active = true
  ) then
    perform cron.schedule(
      'bridgefort-gmail-sync-active-mailboxes-v2',
      '*/2 * * * *',
      'select bridgefort_private.schedule_active_gmail_mailbox_syncs();'
    );
  end if;
end;
$schedule$;
