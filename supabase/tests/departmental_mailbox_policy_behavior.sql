-- Behavioural tests for individual mailbox assignment and departmental matrix limits.
\set ON_ERROR_STOP on

do $$
declare
  u_direct uuid := '10000000-0000-0000-0000-000000000001';
  u_role_only uuid := '10000000-0000-0000-0000-000000000002';
  u_outside uuid := '10000000-0000-0000-0000-000000000003';
  u_global uuid := '10000000-0000-0000-0000-000000000005';
  got boolean;
  n integer;
begin
  -- Execute as a trusted server-side caller while evaluating arbitrary target users.
  perform set_config('request.jwt.claim.role', 'service_role', true);

  -- Direct assignment inside the role matrix is permitted.
  insert into public.admin_mailboxes(user_id, mailbox_email, mailbox_provider)
  values (u_direct, 'account@bridgeforthomes.com', 'gmail');
  select public.user_mailbox_access(u_direct, 'account@bridgeforthomes.com', 'gmail') into got;
  if got is distinct from true then raise exception 'FAIL: valid direct assignment was not allowed'; end if;

  -- Role membership alone must never grant access.
  select public.user_mailbox_access(u_role_only, 'account@bridgeforthomes.com', 'gmail') into got;
  if got is distinct from false then raise exception 'FAIL: role-only access was allowed'; end if;

  -- A direct assignment outside every active departmental matrix must not grant access.
  select public.user_mailbox_access(u_outside, 'finance@bridgeforthomes.com', 'gmail') into got;
  if got is distinct from false then raise exception 'FAIL: out-of-matrix assignment granted access'; end if;

  -- The global administrator retains the explicit break-glass exception.
  select public.user_mailbox_access(u_global, 'any-mailbox@bridgeforthomes.com', 'gmail') into got;
  if got is distinct from true then raise exception 'FAIL: global-admin exception was lost'; end if;

  -- New out-of-matrix active assignments must be rejected by the trigger.
  begin
    insert into public.admin_mailboxes(user_id, mailbox_email, mailbox_provider)
    values (u_direct, 'finance@bridgeforthomes.com', 'gmail');
    raise exception 'FAIL: out-of-matrix assignment trigger did not reject the insert';
  exception when insufficient_privilege then
    null;
  end;

  -- A global administrator may be assigned a mailbox outside departmental matrices.
  insert into public.admin_mailboxes(user_id, mailbox_email, mailbox_provider)
  values (u_global, 'finance@bridgeforthomes.com', 'gmail');

  -- admin role permits five individually assigned mailboxes, but not a sixth.
  for n in 1..5 loop
    insert into public.admin_mailboxes(user_id, mailbox_email, mailbox_provider)
    values ('10000000-0000-0000-0000-000000000006',
      format('admin-limit-%s@bridgeforthomes.com', n), 'gmail');
  end loop;
  begin
    insert into public.admin_mailboxes(user_id, mailbox_email, mailbox_provider)
    values ('10000000-0000-0000-0000-000000000006',
      'admin-limit-six@bridgeforthomes.com', 'gmail');
    raise exception 'FAIL: admin mailbox ceiling did not reject assignment six';
  exception when insufficient_privilege then
    null;
  end;

  -- admin_dir permits twelve individually assigned mailboxes, but not thirteen.
  for n in 1..12 loop
    insert into public.admin_mailboxes(user_id, mailbox_email, mailbox_provider)
    values ('10000000-0000-0000-0000-000000000007',
      format('director-limit-%s@bridgeforthomes.com', n), 'gmail');
  end loop;
  begin
    insert into public.admin_mailboxes(user_id, mailbox_email, mailbox_provider)
    values ('10000000-0000-0000-0000-000000000007',
      'director-limit-thirteen@bridgeforthomes.com', 'gmail');
    raise exception 'FAIL: admin_dir mailbox ceiling did not reject assignment thirteen';
  exception when insufficient_privilege then
    null;
  end;

  -- Granting admin to a user already above the five-mailbox ceiling is rejected.
  for n in 1..6 loop
    insert into public.admin_mailboxes(user_id, mailbox_email, mailbox_provider)
    values ('10000000-0000-0000-0000-000000000008',
      format('preexisting-%s@bridgeforthomes.com', n), 'gmail');
  end loop;
  begin
    insert into public.admin_roles(user_id, role_name)
    values ('10000000-0000-0000-0000-000000000008', 'admin');
    raise exception 'FAIL: special role grant did not enforce existing assignment ceiling';
  exception when insufficient_privilege then
    null;
  end;

  raise notice 'PASS: direct assignment, role-only denial, out-of-matrix denial, trigger rejection, global-admin exception, admin=5 ceiling, admin_dir=12 ceiling, role-grant ceiling';
end $$;

\i supabase/tests/departmental_mailbox_approval_assertions.sql
