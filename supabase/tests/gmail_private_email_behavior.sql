-- Behavioural checks for private Gmail rows, delivery metadata and explicit sharing.
\set ON_ERROR_STOP on

-- Backfill is conservative: one owner is assigned; a mailbox with two owners is quarantined.
do $$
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
end $$;

-- The owner can read their own Gmail content and its delivery metadata.
set role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000001',false);
do $$
declare n integer;
begin
  select count(*) into n from public.admin_emails where id='20000000-0000-0000-0000-000000000001';
  if n <> 1 then raise exception 'Gmail owner cannot read their own message'; end if;
  select count(*) into n from public.email_delivery_events where event_key='gmail-owner-event';
  if n <> 1 then raise exception 'Gmail owner cannot read their own delivery metadata'; end if;
  select count(*) into n from public.admin_emails where id='20000000-0000-0000-0000-000000000003';
  if n <> 1 then raise exception 'Existing shared Resend mailbox access was broken'; end if;
end $$;

-- A different administrator and a Global Admin cannot read private Gmail data.
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000002',false);
do $$
declare n integer;
begin
  select count(*) into n from public.admin_emails where id='20000000-0000-0000-0000-000000000001';
  if n <> 0 then raise exception 'Another administrator can read private Gmail content'; end if;
  select count(*) into n from public.email_delivery_events where event_key='gmail-owner-event';
  if n <> 0 then raise exception 'Another administrator can read private Gmail delivery metadata'; end if;
end $$;

select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000005',false);
do $$
declare n integer;
begin
  select count(*) into n from public.admin_emails where id='20000000-0000-0000-0000-000000000001';
  if n <> 0 then raise exception 'Global Admin can read private Gmail content'; end if;
  select count(*) into n from public.email_delivery_events where event_key='gmail-owner-event';
  if n <> 0 then raise exception 'Global Admin can read private Gmail delivery metadata'; end if;
  select count(*) into n from public.admin_emails where id='20000000-0000-0000-0000-000000000003';
  if n <> 1 then raise exception 'Global Admin lost existing Resend visibility'; end if;
end $$;

-- The owner explicitly shares one Gmail message with another administrator.
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000001',false);
insert into public.admin_email_shares(email_id,owner_user_id,shared_with_user_id)
values ('20000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000002');

select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000002',false);
do $$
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
end $$;

reset role;
