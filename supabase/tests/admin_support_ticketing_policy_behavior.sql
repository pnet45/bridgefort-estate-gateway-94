-- Isolated behavioural tests for the Admin Console support-ticket RLS boundary.
-- Executed only against the disposable PostgreSQL service in GitHub Actions.
\set ON_ERROR_STOP on

set role authenticated;
do $$
declare
  requester uuid := '10000000-0000-0000-0000-000000000001';
  other_user uuid := '10000000-0000-0000-0000-000000000010';
  it_admin uuid := '10000000-0000-0000-0000-000000000004';
  own_ticket uuid;
  other_ticket uuid;
  n integer;
  ticket_status text;
begin
  -- A canonical admin_roles assignment, not a legacy user_roles entry, grants IT triage.
  perform set_config('request.jwt.claim.sub', requester::text, false);
  if public.is_it_support_admin(requester) then
    raise exception 'FAIL: ordinary requester was classified as IT support';
  end if;
  perform set_config('request.jwt.claim.sub', it_admin::text, false);
  if not public.is_it_support_admin(it_admin) then
    raise exception 'FAIL: active admin_it role in admin_roles did not grant IT support';
  end if;
  perform set_config('request.jwt.claim.sub', other_user::text, false);
  if public.is_it_support_admin(other_user) then
    raise exception 'FAIL: ordinary user was classified as IT support';
  end if;

  -- Requester can create a ticket only for their own account.
  perform set_config('request.jwt.claim.sub', requester::text, false);
  insert into public.support_tickets(requester_id, subject, category, description, priority)
  values (requester, 'Cannot open CRM menu', 'help', 'The CRM menu does not open on my mobile browser.', 'normal')
  returning id into own_ticket;

  begin
    insert into public.support_tickets(requester_id, subject, category, description)
    values (other_user, 'Forged ticket', 'complaint', 'Attempt to create a ticket for another user.');
    raise exception 'FAIL: requester created a ticket for another account';
  exception when insufficient_privilege then
    null;
  end;

  -- Requester cannot set staff-controlled ticket status during creation.
  begin
    execute 'insert into public.support_tickets(requester_id, subject, category, description, status) values ($1, $2, $3, $4, $5)'
      using requester, 'Forged status', 'help', 'Attempt to create a pre-resolved ticket.', 'resolved';
    raise exception 'FAIL: requester set a staff-controlled ticket status';
  exception when insufficient_privilege then
    null;
  end;

  -- Requester sees own ticket, not another person's ticket.
  perform set_config('request.jwt.claim.sub', other_user::text, false);
  insert into public.support_tickets(requester_id, subject, category, description)
  values (other_user, 'Other user issue', 'inquiry', 'A separate issue owned by another user.')
  returning id into other_ticket;

  perform set_config('request.jwt.claim.sub', requester::text, false);
  select count(*) into n from public.support_tickets where id = own_ticket;
  if n <> 1 then raise exception 'FAIL: requester cannot read their own ticket'; end if;
  select count(*) into n from public.support_tickets where id = other_ticket;
  if n <> 0 then raise exception 'FAIL: requester can read another user ticket'; end if;

  -- Requester may add a public reply to their own ticket, but not an internal note.
  insert into public.support_ticket_messages(ticket_id, author_id, body, is_internal)
  values (own_ticket, requester, 'I tried again and the issue persists.', false);
  begin
    insert into public.support_ticket_messages(ticket_id, author_id, body, is_internal)
    values (own_ticket, requester, 'Forged internal note', true);
    raise exception 'FAIL: requester inserted an internal support note';
  exception when insufficient_privilege then
    null;
  end;
  begin
    insert into public.support_ticket_messages(ticket_id, author_id, body, is_internal)
    values (other_ticket, requester, 'Attempt to reply to another account ticket.', false);
    raise exception 'FAIL: requester replied to another user ticket';
  exception when insufficient_privilege then
    null;
  end;

  -- IT support sees all tickets and internal notes, can reply and update status.
  perform set_config('request.jwt.claim.sub', it_admin::text, false);
  select count(*) into n from public.support_tickets where id in (own_ticket, other_ticket);
  if n <> 2 then raise exception 'FAIL: IT support cannot see the full ticket queue'; end if;
  insert into public.support_ticket_messages(ticket_id, author_id, body, is_internal)
  values (own_ticket, it_admin, 'Internal triage note for the IT team.', true);
  select count(*) into n from public.support_ticket_messages
  where ticket_id = own_ticket and is_internal = true;
  if n <> 1 then raise exception 'FAIL: IT support cannot read internal notes'; end if;
  insert into public.support_ticket_messages(ticket_id, author_id, body, is_internal)
  values (own_ticket, it_admin, 'We are investigating this issue.', false);
  update public.support_tickets
  set status = 'resolved', assigned_to = it_admin, resolution_note = 'Verified the menu route and resolved the issue.'
  where id = own_ticket;
  select status into ticket_status from public.support_tickets where id = own_ticket;
  if ticket_status <> 'resolved' then raise exception 'FAIL: IT support could not update ticket status'; end if;
  select count(*) into n from public.support_tickets
  where id = own_ticket and resolved_at is not null;
  if n <> 1 then raise exception 'FAIL: resolved_at trigger did not set resolution timestamp'; end if;

  -- Requester cannot read the internal note, but can read the public support reply.
  perform set_config('request.jwt.claim.sub', requester::text, false);
  select count(*) into n from public.support_ticket_messages where ticket_id = own_ticket and is_internal = true;
  if n <> 0 then raise exception 'FAIL: requester can read internal IT notes'; end if;
  select count(*) into n from public.support_ticket_messages where ticket_id = own_ticket and is_internal = false;
  if n <> 2 then raise exception 'FAIL: requester cannot read public conversation replies'; end if;

  -- Ordinary user cannot change ticket status; RLS must filter the update to zero rows.
  perform set_config('request.jwt.claim.sub', other_user::text, false);
  update public.support_tickets set status = 'closed' where id = own_ticket;
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FAIL: non-IT user updated another account ticket'; end if;

  raise notice 'PASS: canonical IT role, own-ticket creation/read, cross-user isolation, public/internal messages, IT triage, resolution timestamp, and non-IT update denial';
end $$;
reset role;
