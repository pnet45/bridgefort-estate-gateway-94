-- Replace the Gmail sync job's mismatched service-role bearer credential with
-- Bridgefort's existing hashed cron-token contract. The raw token remains in
-- Supabase Vault; the Edge Function compares its SHA-256 hash with
-- public.automation_secrets and never logs or returns it.

create or replace function bridgefort_private.schedule_active_gmail_mailbox_syncs()
returns integer
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_cron_token text;
  v_expected_hash text;
  v_mailbox record;
  v_queued integer := 0;
begin
  select decrypted_secret into v_cron_token
  from vault.decrypted_secrets
  where name = 'inactive_account_reminders_cron_token'
  limit 1;

  select secret_hash into v_expected_hash
  from public.automation_secrets
  where secret_name = 'inactive_account_reminders'
    and is_active is true
  limit 1;

  if coalesce(v_cron_token, '') = '' or coalesce(v_expected_hash, '') = '' then
    raise exception 'The existing Bridgefort Gmail cron credential is unavailable';
  end if;

  if encode(extensions.digest(v_cron_token, 'sha256'), 'hex') <> v_expected_hash then
    raise exception 'The Gmail cron Vault credential does not match its active hash';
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
        from unnest(regexp_split_to_array(m.provider_account_id, '[,;\\n]+')) as allowed(account)
        where lower(btrim(allowed.account)) = lower(btrim(t.google_account_email))
      )
    order by lower(m.mailbox_email), lower(t.google_account_email)
  loop
    perform net.http_post(
      url := 'https://xyvspvtdaacqfmfocvhw.supabase.co/functions/v1/gmail-sync-to-db',
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'x-bridgefort-cron-token', v_cron_token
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
  'Internal cron entry point. Queues Gmail sync only for active assigned mailbox/Google identity pairs using Bridgefort hashed cron authentication.';

do $schedule$
declare
  v_job record;
begin
  if current_user <> 'postgres' then
    raise exception 'Gmail sync cron migration must run as postgres; current role is %', current_user;
  end if;

  for v_job in
    select jobid from cron.job
    where jobname = 'bridgefort-gmail-sync-active-mailboxes-v2'
  loop
    perform cron.unschedule(v_job.jobid);
  end loop;

  perform cron.schedule(
    'bridgefort-gmail-sync-active-mailboxes-v2',
    '*/2 * * * *',
    'select bridgefort_private.schedule_active_gmail_mailbox_syncs();'
  );
end;
$schedule$;
