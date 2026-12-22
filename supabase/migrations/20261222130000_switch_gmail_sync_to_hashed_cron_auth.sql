-- Replace the Gmail sync job's mismatched service-role bearer credential with
-- Bridgefort's existing hashed cron-token contract. The raw token remains in
-- Supabase Vault; the Edge Function compares its SHA-256 hash with
-- public.automation_secrets and never logs or returns it.

do $schedule$
declare
  v_cron_token text;
  v_expected_hash text;
  v_job record;
begin
  if current_user <> 'postgres' then
    raise exception 'Gmail sync cron migration must run as postgres; current role is %', current_user;
  end if;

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

  if encode(digest(v_cron_token, 'sha256'), 'hex') <> v_expected_hash then
    raise exception 'The Gmail cron Vault credential does not match its active hash';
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
    $command$
      select net.http_post(
        url := 'https://xyvspvtdaacqfmfocvhw.supabase.co/functions/v1/gmail-sync-to-db',
        headers := jsonb_build_object(
          'Content-Type', 'application/json',
          'x-bridgefort-cron-token', (
            select decrypted_secret
            from vault.decrypted_secrets
            where name = 'inactive_account_reminders_cron_token'
            limit 1
          )
        ),
        body := jsonb_build_object(
          'maxPerLabel', 25,
          'mailboxEmail', null
        )
      );
    $command$
  );
end;
$schedule$;
