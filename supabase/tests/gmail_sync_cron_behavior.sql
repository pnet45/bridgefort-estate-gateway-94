-- Behavioural assertions for the scheduled Gmail sync cron migration.
\set ON_ERROR_STOP on

select bridgefort_private.schedule_active_gmail_mailbox_syncs() as queued_mailbox_syncs;

do $$
declare
  request_count integer;
  scheduled_owner text;
begin
  select count(*) into request_count from net.test_http_requests;
  if request_count <> 3 then
    raise exception 'Expected exactly three requests for active, authorized Gmail identities; got %', request_count;
  end if;

  if not exists (
    select 1 from net.test_http_requests
    where request_body->>'mailboxEmail' = 'dpo@bridgeforthomes.com'
      and request_body->>'mailboxId' = '30000000-0000-0000-0000-000000000001'
      and request_body->>'googleAccountEmail' = 'info.bridgeforthomes@gmail.com'
  ) then
    raise exception 'DPO Gmail mailbox sync request was not queued with its authorized identity';
  end if;

  if (select count(*) from net.test_http_requests
      where request_body->>'mailboxEmail' = 'shared@bridgeforthomes.com') <> 2 then
    raise exception 'Expected both explicitly approved Google identities for the shared mailbox';
  end if;

  if exists (
    select 1 from net.test_http_requests
    where request_body->>'mailboxEmail' in ('inactive@bridgeforthomes.com', 'unlinked@bridgeforthomes.com', 'resend@bridgeforthomes.com')
  ) then
    raise exception 'Inactive, unlinked, or non-Gmail mailbox was queued for sync';
  end if;

  if exists (
    select 1 from net.test_http_requests
    where request_headers->>'apikey' <> 'test-service-role-key'
       or request_headers->>'x-bridgefort-cron-key' <> 'test-service-role-key'
       or request_headers ? 'Authorization'
  ) then
    raise exception 'Scheduled Gmail request must use the Vault API key and private cron header, not Authorization';
  end if;

  select username into scheduled_owner from cron.job
  where jobname = 'bridgefort-gmail-sync-active-mailboxes-v2' and active = true;
  if scheduled_owner is distinct from 'postgres' then
    raise exception 'Scheduled Gmail job must run as postgres to read the Vault view; owner was %', scheduled_owner;
  end if;

  if has_function_privilege('anon', 'bridgefort_private.schedule_active_gmail_mailbox_syncs()', 'EXECUTE')
     or has_function_privilege('authenticated', 'bridgefort_private.schedule_active_gmail_mailbox_syncs()', 'EXECUTE')
     or has_function_privilege('service_role', 'bridgefort_private.schedule_active_gmail_mailbox_syncs()', 'EXECUTE') then
    raise exception 'Internal Gmail cron function must not be executable by API roles';
  end if;
end;
$$;

select 'Gmail scheduled sync cron behaviour tests passed' as result;
