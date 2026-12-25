-- Verifies identity-scoped Gmail cooldowns, overlap prevention, and
-- retirement of the obsolete unscoped cron job in the disposable CI database.
\set ON_ERROR_STOP on

do $quota$
declare
  v_owner uuid := '10000000-0000-0000-0000-000000000001';
  v_mailbox_id uuid;
  v_second_mailbox_id uuid;
  v_google_email text;
  v_retry_at timestamptz;
  v_before integer;
begin
  if exists (select 1 from cron.job where jobname='gmail-sync-every-120-seconds') then
    raise exception 'Obsolete unscoped Gmail cron job was not retired';
  end if;
  if not exists (select 1 from cron.job where jobname='bridgefort-gmail-sync-active-mailboxes-v2') then
    raise exception 'The active mailbox-aware Gmail scheduler must remain installed';
  end if;

  select m.id into v_mailbox_id
  from public.admin_mailboxes m
  where m.user_id=v_owner
    and lower(m.mailbox_email)='account@bridgeforthomes.com'
    and lower(m.mailbox_provider)='gmail'
    and m.status='active'
  order by m.id
  limit 1;

  select lower(t.google_account_email) into v_google_email
  from public.gmail_oauth_tokens t
  where t.mailbox_id=v_mailbox_id and t.is_active=true
  limit 1;

  select m.id into v_second_mailbox_id
  from public.admin_mailboxes m
  where m.user_id=v_owner
    and lower(m.mailbox_email)='account@bridgeforthomes.com'
    and lower(m.mailbox_provider)='gmail'
    and m.status='active'
    and m.id <> v_mailbox_id
  order by m.id
  limit 1;

  if v_mailbox_id is null or v_google_email is null then
    raise exception 'Expected active owner assignment and Google identity fixture';
  end if;

  if not public.acquire_gmail_sync_lock(v_mailbox_id,v_google_email,v_owner) then
    raise exception 'First sync should acquire the identity lock';
  end if;
  v_retry_at := public.get_gmail_sync_cooldown(v_owner,v_google_email);
  if v_retry_at is null or v_retry_at <= now() then
    raise exception 'Active Gmail sync lock must be visible to Email Center actions';
  end if;
  if public.acquire_gmail_sync_lock(v_mailbox_id,v_google_email,v_owner) then
    raise exception 'A second overlapping sync must not acquire the same identity lock';
  end if;
  if v_second_mailbox_id is not null
     and public.acquire_gmail_sync_lock(v_second_mailbox_id,v_google_email,v_owner) then
    raise exception 'The same owner Google identity must share one lock across mailbox assignments';
  end if;

  perform public.release_gmail_sync_lock(v_mailbox_id,v_google_email,v_owner);
  v_retry_at := public.record_gmail_sync_rate_limit(
    v_mailbox_id,v_google_email,v_owner,now()+interval '5 minutes'
  );
  if v_retry_at < now()+interval '4 minutes' then
    raise exception 'Gmail Retry-After cooldown was not persisted';
  end if;
  if public.acquire_gmail_sync_lock(v_mailbox_id,v_google_email,v_owner) then
    raise exception 'A quota-limited Google identity must not start another sync during cooldown';
  end if;

  -- Ignore scheduler requests emitted by the preceding privacy behavior
  -- suite; inspect only requests from this cooldown-specific scheduler run.
  truncate table net.test_http_requests;
  perform bridgefort_private.schedule_active_gmail_mailbox_syncs();
  if exists (
    select 1 from net.test_http_requests
    where lower(request_body->>'googleAccountEmail')=v_google_email
  ) then
    raise exception 'The scheduler queued an identity still inside its Gmail quota cooldown';
  end if;

  if has_function_privilege('authenticated','public.acquire_gmail_sync_lock(uuid,text,uuid)','execute')
     or has_function_privilege('anon','public.acquire_gmail_sync_lock(uuid,text,uuid)','execute') then
    raise exception 'Gmail sync lock RPC must not be callable by public users';
  end if;
  if not has_function_privilege('service_role','public.acquire_gmail_sync_lock(uuid,text,uuid)','execute') then
    raise exception 'Service role must be able to acquire Gmail sync locks';
  end if;
end
$quota$;
