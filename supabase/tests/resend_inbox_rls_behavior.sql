-- Verify Resend inbox rows are visible only through their assigned recipient mailbox.
\set ON_ERROR_STOP on

begin;

set local role authenticated;
select set_config('request.jwt.claim.role', 'authenticated', true);
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000001', true);

do $$
declare n integer;
begin
  select count(*) into n from public.admin_emails
  where id='20000000-0000-0000-0000-000000000001';
  if n <> 0 then raise exception 'FAIL: sender mailbox owner read another recipient mailbox inbox'; end if;

  select count(*) into n from public.admin_emails
  where id='20000000-0000-0000-0000-000000000002';
  if n <> 1 then raise exception 'FAIL: assigned sender mailbox owner could not read own inbox'; end if;

  select count(*) into n from public.admin_emails
  where id='20000000-0000-0000-0000-000000000003';
  if n <> 0 then raise exception 'FAIL: Resend sender gained access to Gmail-assigned DPO inbox'; end if;

  update public.admin_emails set subject='unauthorized update'
  where id='20000000-0000-0000-0000-000000000001';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FAIL: sender mailbox owner updated another inbox'; end if;

  delete from public.admin_emails
  where id='20000000-0000-0000-0000-000000000001';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FAIL: sender mailbox owner deleted another inbox'; end if;

  begin
    insert into public.admin_emails(source, folder, to_email, from_email, subject)
    values ('resend', 'inbox', 'recipient@bridgeforthomes.com', 'sender@bridgeforthomes.com', 'forged inbox row');
    raise exception 'FAIL: sender mailbox owner inserted into another inbox';
  exception when insufficient_privilege then
    null;
  end;
end $$;

-- Switch caller identity to the actual recipient mailbox owner.
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000002', true);
do $$
declare n integer;
begin
  select count(*) into n from public.admin_emails
  where id='20000000-0000-0000-0000-000000000001';
  if n <> 1 then raise exception 'FAIL: assigned recipient mailbox owner could not read own Resend inbox'; end if;
end $$;

-- A user assigned to the Gmail mailbox can read mail delivered by Resend to
-- that exact address, but cannot read other Resend inboxes.
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000007', true);
do $$
declare n integer;
begin
  select count(*) into n from public.admin_emails
  where id='20000000-0000-0000-0000-000000000003';
  if n <> 1 then raise exception 'FAIL: Gmail-assigned DPO mailbox owner could not read its Resend-delivered inbox'; end if;

  select count(*) into n from public.admin_emails
  where id in ('20000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000002');
  if n <> 0 then raise exception 'FAIL: Gmail-assigned DPO mailbox owner read another Resend inbox'; end if;

  update public.admin_emails set subject='DPO Gmail mailbox can manage Resend inbound'
  where id='20000000-0000-0000-0000-000000000003';
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'FAIL: Gmail-assigned DPO mailbox owner could not update its Resend-delivered inbox'; end if;
end $$;

-- Global administrators retain the explicit break-glass path.
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000005', true);
do $$
declare n integer;
begin
  select count(*) into n from public.admin_emails;
  if n <> 3 then raise exception 'FAIL: global administrator lost Resend inbox access'; end if;
end $$;

rollback;
