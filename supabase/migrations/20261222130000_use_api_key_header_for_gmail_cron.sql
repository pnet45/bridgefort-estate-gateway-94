-- Run the scheduled Gmail importer as postgres so it can read the single Vault
-- credential it needs. The previous job was created by supabase_read_only_user,
-- which cannot decrypt vault.decrypted_secrets, and it also called the importer
-- without a mailbox identity.
--
-- This private SECURITY DEFINER wrapper sends one authenticated sync request for
-- each active Gmail mailbox + Google identity pair. It never returns the secret.

create schema if not exists bridgefort_private authorization postgres;
revoke all on schema bridgefort_private from public, anon, authenticated, service_role;

create or replace function bridgefort_private.schedule_active_gmail_mailbox_syncs()
returns integer
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_service_key text;
  v_mailbox record;
  v_queued integer := 0;
begin
  select ds.decrypted_secret
    into v_service_key
    from vault.decrypted_secrets ds
   where ds.name = 'gmail_sync_service_role_key'
   limit 1;

  if coalesce(v_service_key, '') = '' then
    raise exception 'gmail_sync_service_role_key is missing from Supabase Vault';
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
        'apikey', v_service_key,
        'x-bridgefort-cron-key', v_service_key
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
  'Internal cron entry point. Queues Gmail sync for active, explicitly assigned mailbox/Google identity pairs using the Vault service key.';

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
