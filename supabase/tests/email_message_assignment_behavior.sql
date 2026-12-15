-- Behavioural tests for Email Center assignment RPCs and accountability.
\set ON_ERROR_STOP on
do $$
declare assignment_row public.email_message_assignments; history_count integer;
begin
  perform set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000005',true);
  assignment_row := public.set_email_message_assignment(
    'account@bridgeforthomes.com','gmail','gmail',
    '20000000-0000-0000-0000-000000000001',
    '10000000-0000-0000-0000-000000000001','Open'
  );
  if assignment_row.assigned_to <> '10000000-0000-0000-0000-000000000001' then
    raise exception 'Manager could not assign message to mailbox-approved staff';
  end if;
  select count(*) into history_count from public.email_message_assignment_history where assignment_id=assignment_row.id and action='assigned' and changed_by='10000000-0000-0000-0000-000000000005';
  if history_count <> 1 then raise exception 'Assignment actor and timestamp history was not recorded'; end if;

  perform set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000001',true);
  if not exists(select 1 from public.get_email_message_assignments('account@bridgeforthomes.com') a where a.id=assignment_row.id and a.assigned_to_name='Ada Accounts') then
    raise exception 'Assigned staff cannot see their own queue or assignee identity';
  end if;
  assignment_row := public.update_email_message_assignment_status(assignment_row.id,'In Progress');
  if assignment_row.status <> 'In Progress' then raise exception 'Assigned staff could not update message status'; end if;

  perform set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000002',true);
  begin
    perform public.update_email_message_assignment_status(assignment_row.id,'Resolved');
    raise exception 'Unassigned staff unexpectedly changed assignment status';
  exception when insufficient_privilege then null;
  end;

  -- Exercise table RLS as authenticated users, not as the postgres fixture owner.
  set local role authenticated;
  perform set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000002',true);
  select count(*) into history_count from public.email_message_assignments where mailbox_email='account@bridgeforthomes.com';
  if history_count <> 0 then raise exception 'Staff without account mailbox access can read assignment rows'; end if;
  select count(*) into history_count from public.email_message_assignment_history where mailbox_email='account@bridgeforthomes.com';
  if history_count <> 0 then raise exception 'Staff without account mailbox access can read assignment history'; end if;

  perform set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000001',true);
  select count(*) into history_count from public.email_message_assignments where id=assignment_row.id;
  if history_count <> 1 then raise exception 'Assigned staff cannot read their own assignment row'; end if;
  select count(*) into history_count from public.email_message_assignment_history where assignment_id=assignment_row.id;
  if history_count < 2 then raise exception 'Assigned staff cannot read their own assignment history'; end if;
  reset role;

  perform set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000005',true);
  assignment_row := public.set_email_message_assignment(
    'account@bridgeforthomes.com','gmail','gmail',
    '20000000-0000-0000-0000-000000000001',
    null,'Open'
  );
  if assignment_row.assigned_to is not null then raise exception 'Unassignment did not clear the owner'; end if;
  select count(*) into history_count from public.email_message_assignment_history where assignment_id=assignment_row.id and action='unassigned';
  if history_count <> 1 then raise exception 'Unassignment history was not preserved'; end if;
end $$;
