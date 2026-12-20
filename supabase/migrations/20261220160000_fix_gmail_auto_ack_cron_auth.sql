-- Correct Gmail auto-ack scheduler authentication to use the established hashed cron token.
do $do$ declare existing_job record; begin
  for existing_job in select jobid from cron.job where jobname = 'bridgefort-gmail-auto-acknowledgements' loop
    perform cron.unschedule(existing_job.jobid);
  end loop;
end $do$;

select cron.schedule('bridgefort-gmail-auto-acknowledgements', '*/2 * * * *', $job$
  select net.http_post(
    url := 'https://xyvspvtdaacqfmfocvhw.supabase.co/functions/v1/gmail-auto-ack',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-bridgefort-cron-token', (
        select decrypted_secret from vault.decrypted_secrets
        where name = 'inactive_account_reminders_cron_token'
      )
    ),
    body := jsonb_build_object('source', 'pg_cron', 'scheduled_at', now())
  );
$job$);

-- Keeps the scheduled worker on the same hashed-token authentication contract as other Bridgefort cron jobs.
