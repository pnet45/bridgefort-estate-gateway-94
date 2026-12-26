-- Behavioural checks for private Gmail rows, delivery metadata and explicit sharing.
\set ON_ERROR_STOP on

-- Backfill is conservative: one owner is assigned; a mailbox with two owners is quarantined.
do $privacy$
begin
  if (select gmail_owner_user_id from public.admin_emails where id='20000000-0000-0000-0000-000000000001')
     <> '10000000-0000-0000-0000-000000000001'::uuid then
    raise exception 'Unique-owner legacy Gmail row was not safely backfilled';
  end if;
  if (select gmail_owner_user_id from public.admin_emails where id='20000000-0000-0000-0000-000000000002') is not null then
    raise exception 'Ambiguous legacy Gmail row must remain quarantined';
  end if;
  if (select gmail_google_account_email from public.admin_emails where id='20000000-0000-0000-0000-000000000001') <> 'account.personal@gmail.com' then
    raise exception 'Unique legacy Google identity was not safely backfilled';
  end if;
  if has_table_privilege('authenticated','public.gmail_oauth_tokens','select') then
    raise exception 'Authenticated administrators must not have direct OAuth token table access';
  end if;
end $privacy$;

-- The new uniqueness scope permits the same Gmail message ID under a
-- different Google identity while retaining one row per assignment/identity.
insert into public.admin_emails(
  id,source,from_email,to_email,subject,body,account_email,external_ref,
  gmail_owner_user_id,gmail_mailbox_id,gmail_google_account_email
)
select
  '20000000-0000-0000-0000-000000000004','gmail','client@example.com',
  'account@bridgeforthomes.com','Same provider ID, second Google identity',
  'Separate account copy','account@bridgeforthomes.com','legacy-owner-message',
  '10000000-0000-0000-0000-000000000001',m.id,'second.account@gmail.com'
from public.admin_mailboxes m
where m.user_id='10000000-0000-0000-0000-000000000001'
  and m.mailbox_email='account@bridgeforthomes.com'
  and m.mailbox_provider='gmail'
limit 1;
insert into public.admin_emails(
  id,source,from_email,to_email,subject,body,account_email,external_ref,
  gmail_owner_user_id,gmail_mailbox_id,gmail_google_account_email
)
select
  '20000000-0000-0000-0000-000000000006','gmail','client@example.com',
  'account@bridgeforthomes.com','Duplicate same identity assignment',
  'Should conflict by owner/mailbox/identity','account@bridgeforthomes.com','legacy-owner-message',
  '10000000-0000-0000-0000-000000000001',m.id,'account.personal@gmail.com'
from public.admin_mailboxes m
where m.user_id='10000000-0000-0000-0000-000000000001'
  and m.mailbox_email='account@bridgeforthomes.com'
  and m.mailbox_provider='gmail'
  and m.id <> (select gmail_mailbox_id from public.admin_emails where id='20000000-0000-0000-0000-000000000001')
limit 1
on conflict do nothing;

do $privacy$
begin
  if (select count(*) from public.admin_emails where source='gmail' and external_ref='legacy-owner-message') <> 2 then
    raise exception 'Gmail message uniqueness must be scoped by owner, company mailbox and Google identity';
  end if;
end $privacy$;

-- The owner can read their own Gmail content and its delivery metadata.
set role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000001',false);
do $privacy$
declare n integer;
begin
  select count(*) into n from public.admin_emails where id='20000000-0000-0000-0000-000000000001';
  if n <> 1 then raise exception 'Gmail owner cannot read their own message'; end if;
  select count(*) into n from public.email_delivery_events where event_key='gmail-owner-event';
  if n <> 1 then raise exception 'Gmail owner cannot read their own delivery metadata'; end if;
  select count(*) into n from public.admin_emails where id='20000000-0000-0000-0000-000000000003';
  if n <> 1 then raise exception 'Existing shared Resend mailbox access was broken'; end if;
end $privacy$;

-- OAuth callback state must carry an exact owner assignment.
do $privacy$
begin
  if not exists (
    select 1 from pg_catalog.pg_attribute
    where attrelid='public.gmail_oauth_state'::regclass
      and attname='mailbox_id' and not attisdropped
  ) then
    raise exception 'Gmail OAuth state is not bound to an exact assignment';
  end if;
end $privacy$;

-- Even the owner cannot forge the assignment / Google identity on a mirrored row.
do $privacy$
begin
  begin
    update public.admin_emails
      set gmail_google_account_email='other-admin@gmail.com'
      where id='20000000-0000-0000-0000-000000000001';
    raise exception 'Owner unexpectedly changed the Gmail identity binding';
  exception when others then
    if sqlerrm = 'Owner unexpectedly changed the Gmail identity binding' then raise; end if;
    if position('immutable' in sqlerrm) = 0 then raise; end if;
  end;
end $privacy$;

-- A different administrator and a Global Admin cannot read private Gmail data.
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000002',false);
do $privacy$
declare n integer;
begin
  select count(*) into n from public.admin_emails where id='20000000-0000-0000-0000-000000000001';
  if n <> 0 then raise exception 'Another administrator can read private Gmail content'; end if;
  select count(*) into n from public.email_delivery_events where event_key='gmail-owner-event';
  if n <> 0 then raise exception 'Another administrator can read private Gmail delivery metadata'; end if;
end $privacy$;

select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000005',false);
do $privacy$
declare n integer;
begin
  select count(*) into n from public.admin_emails where id='20000000-0000-0000-0000-000000000001';
  if n <> 0 then raise exception 'Global Admin can read private Gmail content'; end if;
  select count(*) into n from public.email_delivery_events where event_key='gmail-owner-event';
  if n <> 0 then raise exception 'Global Admin can read private Gmail delivery metadata'; end if;
  select count(*) into n from public.admin_emails where id='20000000-0000-0000-0000-000000000003';
  if n <> 1 then raise exception 'Global Admin lost existing Resend visibility'; end if;
  select count(*) into n from public.email_message_assignments where message_source='gmail';
  if n <> 0 then raise exception 'Global Admin can read private Gmail assignment metadata'; end if;
  select count(*) into n from public.email_message_assignment_history where message_source='gmail';
  if n <> 0 then raise exception 'Global Admin can read private Gmail assignment history'; end if;
  select count(*) into n from public.get_email_message_assignments('account@bridgeforthomes.com') where message_source='gmail';
  if n <> 0 then raise exception 'Gmail assignment RPC exposed private message metadata'; end if;
  select count(*) into n from public.get_email_message_assignments('account@bridgeforthomes.com') where message_source='resend';
  if n <> 1 then raise exception 'Resend assignment RPC visibility was broken'; end if;
  begin
    perform 1 from public.get_email_message_assignment_history('30000000-0000-0000-0000-000000000001');
    raise exception 'Gmail assignment history RPC exposed a private record';
  exception when others then
    if position('Not authorised to view this assignment history' in sqlerrm) = 0 then raise; end if;
  end;
end $privacy$;

select set_config('request.jwt.claim.role','authenticated',false);
do $privacy$
declare v_assignment_id uuid;
begin
  select id into v_assignment_id
  from public.admin_mailboxes
  where user_id='10000000-0000-0000-0000-000000000001'
    and mailbox_email='account@bridgeforthomes.com'
    and mailbox_provider='gmail'
  order by id
  limit 1;

  begin
    update public.admin_mailboxes
    set user_id='10000000-0000-0000-0000-000000000005'
    where id=v_assignment_id;
    raise exception 'Global Admin unexpectedly transferred an active private Gmail assignment';
  exception when others then
    if position('disconnect their Google accounts' in sqlerrm) = 0 then raise; end if;
  end;

  begin
    delete from public.admin_mailboxes where id=v_assignment_id;
    raise exception 'Global Admin unexpectedly deleted an active private Gmail assignment';
  exception when others then
    if position('disconnect their Google accounts' in sqlerrm) = 0 then raise; end if;
  end;
end $privacy$;

-- Global Admin mailbox-management lookups must not reveal another user's Gmail connections.
do $privacy$
declare n integer;
begin
  select count(*) into n
  from public.get_available_mailboxes('10000000-0000-0000-0000-000000000001'::uuid)
  where lower(mailbox_provider)='gmail';
  if n <> 0 then
    raise exception 'Global Admin can enumerate another administrator Gmail assignments';
  end if;
end $privacy$;

-- The owner sees their own Gmail assignments as connected even without a
-- provider_account_id allow-list entry.
update public.admin_mailboxes
set provider_account_id = null
where user_id='10000000-0000-0000-0000-000000000001'
  and mailbox_email='account@bridgeforthomes.com'
  and mailbox_provider='gmail';
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000001',false);
do $privacy$
declare n integer;
begin
  select count(*) into n
  from public.get_available_mailboxes('10000000-0000-0000-0000-000000000001'::uuid)
  where lower(mailbox_provider)='gmail' and is_connected;
  if n <> 2 then
    raise exception 'Owner mailbox picker did not report each unique active Gmail mailbox as connected';
  end if;
end $privacy$;

-- The owner explicitly shares one Gmail message with another administrator.
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000001',false);
select public.set_admin_email_shares(
  '20000000-0000-0000-0000-000000000001',
  array['10000000-0000-0000-0000-000000000002'::uuid]
);

select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000002',false);
do $privacy$
declare n integer; affected integer;
begin
  select count(*) into n from public.admin_emails where id='20000000-0000-0000-0000-000000000001';
  if n <> 1 then raise exception 'Explicitly shared Gmail message is not visible to recipient'; end if;
  select count(*) into n from public.email_delivery_events where event_key='gmail-owner-event';
  if n <> 1 then raise exception 'Explicitly shared Gmail delivery metadata is not visible'; end if;
  update public.admin_emails set subject='Unauthorized edit' where id='20000000-0000-0000-0000-000000000001';
  get diagnostics affected = row_count;
  if affected <> 0 then raise exception 'Shared recipient must not be able to edit the Gmail message'; end if;
  delete from public.admin_emails where id='20000000-0000-0000-0000-000000000001';
  get diagnostics affected = row_count;
  if affected <> 0 then raise exception 'Shared recipient must not be able to delete the Gmail message'; end if;
end $privacy$;

reset role;

-- The shared assignment workflow must reject private Gmail messages even when
-- called directly or through a SECURITY DEFINER assignment RPC.
do $privacy$
begin
  begin
    insert into public.email_message_assignments(mailbox_email,message_source,message_id,assigned_to,assigned_by,status)
    values ('account@bridgeforthomes.com','gmail','20000000-0000-0000-0000-000000000001',
      '10000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000005','Open');
    raise exception 'Gmail message was unexpectedly assigned through the shared workflow';
  exception when others then
    if position('Private Gmail messages can only be shared' in sqlerrm) = 0 then raise; end if;
  end;
end $privacy$;

-- Shared assignment rows must not retain or accept private Google identities.
update public.admin_mailboxes
set provider_account_id='leak@example.com'
where user_id='10000000-0000-0000-0000-000000000001'
  and mailbox_email='account@bridgeforthomes.com'
  and mailbox_provider='gmail';

do $privacy$
begin
  if exists (
    select 1 from public.admin_mailboxes
    where lower(mailbox_provider)='gmail' and provider_account_id is not null
  ) then
    raise exception 'Google identities remain exposed in shared mailbox assignments';
  end if;
end $privacy$;

-- Scheduled sync includes every active owner-owned token, even when the
-- assignment's legacy provider_account_id allow-list is empty. Duplicate rows
-- for one owner/mailbox/Google identity produce one scheduled request.
update public.admin_mailboxes
set provider_account_id = null
where user_id='10000000-0000-0000-0000-000000000001'
  and mailbox_email='account@bridgeforthomes.com'
  and mailbox_provider='gmail';

select bridgefort_private.schedule_active_gmail_mailbox_syncs();

do $privacy$
declare n integer;
begin
  select count(*) into n from net.test_http_requests;
  if n <> 4 then
    raise exception 'Expected four unique active owner/mailbox/Google identity sync requests, got %', n;
  end if;
  if exists (
    select 1 from net.test_http_requests
    where request_body->>'mailboxEmail'='inactive@bridgeforthomes.com'
  ) then
    raise exception 'Inactive Gmail assignment was scheduled';
  end if;
  if not exists (
    select 1 from net.test_http_requests
    where request_body->>'mailboxEmail'='account@bridgeforthomes.com'
      and request_body->>'googleAccountEmail'='account.personal@gmail.com'
  ) then
    raise exception 'Newly self-connected Google identity was excluded by the old allow-list';
  end if;
  if exists (
    select 1 from net.test_http_requests
    where coalesce(request_headers->>'apikey','') <> 'test-gateway-api-key'
       or coalesce(request_headers->>'Authorization','') <> 'Bearer test-gateway-api-key'
       or coalesce(request_headers->>'x-bridgefort-cron-key','') <> 'test-service-role-key'
       or coalesce(request_body->>'mailboxId','') = ''
       or coalesce(request_body->>'googleAccountEmail','') = ''
  ) then
    raise exception 'Scheduled Gmail sync request did not include the gateway key, private cron token and exact identity';
  end if;
  if not public.is_valid_gmail_sync_cron_token('test-service-role-key')
     or public.is_valid_gmail_sync_cron_token('wrong-token') then
    raise exception 'Private Gmail cron token verifier did not validate Vault credentials correctly';
  end if;
  if has_function_privilege('authenticated','public.is_valid_gmail_sync_cron_token(text)','execute')
     or has_function_privilege('anon','public.is_valid_gmail_sync_cron_token(text)','execute') then
    raise exception 'Gmail cron token verifier must not be callable by public users';
  end if;
  if not has_function_privilege('service_role','public.is_valid_gmail_sync_cron_token(text)','execute') then
    raise exception 'Service role must be able to validate the private Gmail cron token';
  end if;
end $privacy$;
