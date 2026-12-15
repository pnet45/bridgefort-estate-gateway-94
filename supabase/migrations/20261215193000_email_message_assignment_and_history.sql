create schema if not exists private;
-- Secure staff assignment, status tracking and immutable accountability history for Email Center.
create table if not exists public.email_message_assignments (
  id uuid primary key default gen_random_uuid(),
  mailbox_email text not null,
  message_source text not null check (message_source in ('gmail','resend','manual','draft','contact_form','email_log')),
  message_id text not null,
  assigned_to uuid references public.profiles(id) on delete set null,
  assigned_by uuid not null references public.profiles(id) on delete restrict,
  status text not null default 'Open' check (status in ('Open','In Progress','Waiting for Client','Resolved')),
  assigned_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (mailbox_email, message_source, message_id)
);
create index if not exists email_message_assignments_assignee_idx on public.email_message_assignments(assigned_to, status, updated_at desc);
create index if not exists email_message_assignments_mailbox_idx on public.email_message_assignments(mailbox_email, updated_at desc);

create table if not exists public.email_message_assignment_history (
  id uuid primary key default gen_random_uuid(),
  assignment_id uuid not null references public.email_message_assignments(id) on delete cascade,
  mailbox_email text not null,
  message_source text not null,
  message_id text not null,
  action text not null check (action in ('assigned','reassigned','unassigned','status_changed')),
  previous_assignee uuid references public.profiles(id) on delete set null,
  new_assignee uuid references public.profiles(id) on delete set null,
  previous_status text,
  new_status text,
  changed_by uuid not null references public.profiles(id) on delete restrict,
  changed_at timestamptz not null default now()
);
create index if not exists email_message_assignment_history_idx on public.email_message_assignment_history(assignment_id, changed_at desc);

-- Internal eligibility check for another staff member. This intentionally mirrors
-- the active mailbox assignment and departmental matrix rules without requiring
-- the acting manager to hold permission to inspect another user's account directly.
create or replace function private.email_assignment_user_mailbox_access(_user_id uuid, _mailbox_email text, _provider text)
returns boolean
language sql stable security definer set search_path = ''
as $function$
  select case when public.is_global_admin(_user_id) then true else exists (
    select 1 from public.admin_mailboxes am
    where am.user_id=_user_id and am.status='active'
      and lower(am.mailbox_email)=lower(_mailbox_email)
      and lower(am.mailbox_provider)=lower(_provider)
      and (
        not exists (
          select 1 from public.admin_roles ar
          where ar.user_id=_user_id and (ar.expires_at is null or ar.expires_at>now())
            and ar.role_name in ('admin_acct','admin_adm','admin_cs','admin_it','admin_legal','admin_sales')
        )
        or exists (
          select 1 from public.admin_roles ar
          join public.role_default_mailboxes rdm on rdm.role_name=ar.role_name
          where ar.user_id=_user_id and (ar.expires_at is null or ar.expires_at>now())
            and ar.role_name in ('admin_acct','admin_adm','admin_cs','admin_it','admin_legal','admin_sales')
            and lower(rdm.mailbox_email)=lower(am.mailbox_email)
            and lower(rdm.mailbox_provider)=lower(am.mailbox_provider)
        )
      )
  ) end;
$function$;
revoke all on function private.email_assignment_user_mailbox_access(uuid,text,text) from public, anon, authenticated;

alter table public.email_message_assignments enable row level security;
alter table public.email_message_assignment_history enable row level security;

drop policy if exists email_assignments_read_authorized on public.email_message_assignments;
create policy email_assignments_read_authorized on public.email_message_assignments
for select to authenticated using (
  (
    public.is_global_admin(auth.uid())
    or public.can_manage_mailboxes(auth.uid())
    or public.user_has_permission(auth.uid(), 'admin:assign_email')
    or assigned_to = auth.uid()
  )
  and (
    public.user_mailbox_access(auth.uid(), mailbox_email, 'resend')
    or public.user_mailbox_access(auth.uid(), mailbox_email, 'gmail')
  )
);
drop policy if exists email_assignment_history_read_authorized on public.email_message_assignment_history;
create policy email_assignment_history_read_authorized on public.email_message_assignment_history
for select to authenticated using (
  (
    public.is_global_admin(auth.uid())
    or public.can_manage_mailboxes(auth.uid())
    or public.user_has_permission(auth.uid(), 'admin:assign_email')
    or changed_by = auth.uid()
    or exists (select 1 from public.email_message_assignments a where a.id = assignment_id and a.assigned_to = auth.uid())
  )
  and (
    public.user_mailbox_access(auth.uid(), mailbox_email, 'resend')
    or public.user_mailbox_access(auth.uid(), mailbox_email, 'gmail')
  )
);
revoke all on public.email_message_assignments from anon, authenticated;
grant select on public.email_message_assignments to authenticated;
revoke all on public.email_message_assignment_history from anon, authenticated;
grant select on public.email_message_assignment_history to authenticated;

create or replace function public.get_email_assignment_staff(_mailbox_email text, _provider text)
returns table(user_id uuid, first_name text, last_name text)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if auth.uid() is null then raise exception 'Authentication required' using errcode='42501'; end if;
  if not (public.is_global_admin(auth.uid()) or public.can_manage_mailboxes(auth.uid()) or public.user_has_permission(auth.uid(),'admin:assign_email')) then
    raise exception 'Email assignment manager permission required' using errcode='42501';
  end if;
  if not public.user_mailbox_access(auth.uid(), lower(trim(_mailbox_email)), lower(_provider)) then
    raise exception 'You do not have access to this mailbox' using errcode='42501';
  end if;
  return query
  select distinct ar.user_id, p.first_name, p.last_name
  from public.admin_roles ar join public.profiles p on p.id=ar.user_id
  where ar.role_name in ('admin','super_admin','admin_dir','admin_adm','admin_acct','admin_sales','admin_cs','admin_legal','admin_it','manager')
    and (ar.expires_at is null or ar.expires_at > now())
    and private.email_assignment_user_mailbox_access(ar.user_id, lower(trim(_mailbox_email)), lower(_provider))
  order by p.first_name nulls last, p.last_name nulls last;
end $$;
revoke all on function public.get_email_assignment_staff(text,text) from public, anon;
grant execute on function public.get_email_assignment_staff(text,text) to authenticated;

drop function if exists public.get_email_message_assignments(text);
create function public.get_email_message_assignments(_mailbox_email text)
returns table(
  id uuid, mailbox_email text, message_source text, message_id text,
  assigned_to uuid, assigned_by uuid, status text, assigned_at timestamptz, updated_at timestamptz,
  assigned_to_name text, assigned_by_name text
)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if auth.uid() is null then raise exception 'Authentication required' using errcode='42501'; end if;
  if not (public.user_mailbox_access(auth.uid(), lower(trim(_mailbox_email)), 'gmail') or public.user_mailbox_access(auth.uid(), lower(trim(_mailbox_email)), 'resend')) then
    raise exception 'Mailbox access required' using errcode='42501';
  end if;
  return query
  select a.id,a.mailbox_email,a.message_source,a.message_id,a.assigned_to,a.assigned_by,a.status,a.assigned_at,a.updated_at,
    nullif(trim(concat_ws(' ', assigned_profile.first_name, assigned_profile.last_name)), ''),
    nullif(trim(concat_ws(' ', assigner_profile.first_name, assigner_profile.last_name)), '')
  from public.email_message_assignments a
  left join public.profiles assigned_profile on assigned_profile.id=a.assigned_to
  left join public.profiles assigner_profile on assigner_profile.id=a.assigned_by
  where a.mailbox_email=lower(trim(_mailbox_email))
    and ((public.is_global_admin(auth.uid()) or public.can_manage_mailboxes(auth.uid()) or public.user_has_permission(auth.uid(),'admin:assign_email')) or a.assigned_to=auth.uid())
  order by a.updated_at desc;
end $$;
revoke all on function public.get_email_message_assignments(text) from public, anon;
grant execute on function public.get_email_message_assignments(text) to authenticated;

create or replace function public.set_email_message_assignment(
  _mailbox_email text, _provider text, _message_source text, _message_id text, _assignee uuid, _status text default 'Open'
) returns public.email_message_assignments
language plpgsql security definer set search_path = ''
as $$
declare prior public.email_message_assignments; result public.email_message_assignments; action_name text;
begin
  if auth.uid() is null then raise exception 'Authentication required' using errcode='42501'; end if;
  if not (public.is_global_admin(auth.uid()) or public.can_manage_mailboxes(auth.uid()) or public.user_has_permission(auth.uid(),'admin:assign_email')) then
    raise exception 'Email assignment manager permission required' using errcode='42501';
  end if;
  if not public.user_mailbox_access(auth.uid(), lower(trim(_mailbox_email)), lower(_provider)) then
    raise exception 'You do not have access to this mailbox' using errcode='42501';
  end if;
  if _message_source not in ('gmail','resend','manual','draft','contact_form','email_log') or nullif(trim(_message_id),'') is null then
    raise exception 'Invalid message reference' using errcode='22023';
  end if;
  if _status not in ('Open','In Progress','Waiting for Client','Resolved') then raise exception 'Invalid status' using errcode='22023'; end if;
  if _assignee is not null then
    if not exists (select 1 from public.admin_roles ar where ar.user_id=_assignee and ar.role_name in ('admin','super_admin','admin_dir','admin_adm','admin_acct','admin_sales','admin_cs','admin_legal','admin_it','manager') and (ar.expires_at is null or ar.expires_at>now()))
      or not private.email_assignment_user_mailbox_access(_assignee, lower(trim(_mailbox_email)), lower(_provider)) then
      raise exception 'Selected staff member is not eligible for this mailbox' using errcode='42501';
    end if;
  end if;
  if _message_source in ('gmail','resend','manual','draft') and not exists (
    select 1 from public.admin_emails e where e.id::text=_message_id and e.source=_message_source
  ) then raise exception 'Email message not found in this mailbox' using errcode='P0002'; end if;
  if _message_source='contact_form' and not exists (
    select 1 from public.contact_messages m where m.id::text=_message_id
  ) then raise exception 'Contact message not found' using errcode='P0002'; end if;
  if _message_source='email_log' and not exists (
    select 1 from public.email_logs l where l.id::text=_message_id
  ) then raise exception 'Sent email record not found' using errcode='P0002'; end if;
  select * into prior from public.email_message_assignments a where a.mailbox_email=lower(trim(_mailbox_email)) and a.message_source=_message_source and a.message_id=_message_id for update;
  if _assignee is null then
    if prior.id is null then return null; end if;
    update public.email_message_assignments set assigned_to=null, assigned_by=auth.uid(), updated_at=now() where id=prior.id;
    insert into public.email_message_assignment_history(assignment_id,mailbox_email,message_source,message_id,action,previous_assignee,new_assignee,previous_status,new_status,changed_by)
    values(prior.id,prior.mailbox_email,prior.message_source,prior.message_id,'unassigned',prior.assigned_to,null,prior.status,null,auth.uid());
    select * into result from public.email_message_assignments where id=prior.id;
    return result;
  end if;
  if prior.id is null then
    insert into public.email_message_assignments(mailbox_email,message_source,message_id,assigned_to,assigned_by,status)
    values(lower(trim(_mailbox_email)),_message_source,_message_id,_assignee,auth.uid(),_status) returning * into result;
    action_name := 'assigned';
  else
    update public.email_message_assignments set assigned_to=_assignee, assigned_by=auth.uid(), status=_status, updated_at=now(),
      assigned_at=case when assigned_to is distinct from _assignee then now() else assigned_at end
    where id=prior.id returning * into result;
    action_name := case when prior.assigned_to is distinct from _assignee then 'reassigned' else 'status_changed' end;
  end if;
  insert into public.email_message_assignment_history(assignment_id,mailbox_email,message_source,message_id,action,previous_assignee,new_assignee,previous_status,new_status,changed_by)
  values(result.id,result.mailbox_email,result.message_source,result.message_id,action_name,prior.assigned_to,result.assigned_to,prior.status,result.status,auth.uid());
  return result;
end $$;
revoke all on function public.set_email_message_assignment(text,text,text,text,uuid,text) from public, anon;
grant execute on function public.set_email_message_assignment(text,text,text,text,uuid,text) to authenticated;

create or replace function public.update_email_message_assignment_status(_assignment_id uuid, _status text)
returns public.email_message_assignments
language plpgsql security definer set search_path = ''
as $$
declare prior public.email_message_assignments; result public.email_message_assignments;
begin
  if auth.uid() is null then raise exception 'Authentication required' using errcode='42501'; end if;
  if _status not in ('Open','In Progress','Waiting for Client','Resolved') then raise exception 'Invalid status' using errcode='22023'; end if;
  select * into prior from public.email_message_assignments where id=_assignment_id for update;
  if prior.id is null then raise exception 'Assignment not found' using errcode='P0002'; end if;
  if not (prior.assigned_to=auth.uid() or public.is_global_admin(auth.uid()) or public.can_manage_mailboxes(auth.uid()) or public.user_has_permission(auth.uid(),'admin:assign_email')) then
    raise exception 'Only the assigned staff member or an authorised manager can change status' using errcode='42501';
  end if;
  if not (public.user_mailbox_access(auth.uid(),prior.mailbox_email,'gmail') or public.user_mailbox_access(auth.uid(),prior.mailbox_email,'resend')) then
    raise exception 'Mailbox access required' using errcode='42501';
  end if;
  update public.email_message_assignments set status=_status,updated_at=now() where id=_assignment_id returning * into result;
  insert into public.email_message_assignment_history(assignment_id,mailbox_email,message_source,message_id,action,previous_assignee,new_assignee,previous_status,new_status,changed_by)
  values(result.id,result.mailbox_email,result.message_source,result.message_id,'status_changed',prior.assigned_to,result.assigned_to,prior.status,result.status,auth.uid());
  return result;
end $$;
revoke all on function public.update_email_message_assignment_status(uuid,text) from public, anon;
grant execute on function public.update_email_message_assignment_status(uuid,text) to authenticated;

drop function if exists public.get_email_message_assignment_history(uuid);
create function public.get_email_message_assignment_history(_assignment_id uuid)
returns table(
  id uuid, assignment_id uuid, mailbox_email text, message_source text, message_id text,
  action text, previous_assignee uuid, new_assignee uuid, previous_status text, new_status text,
  changed_by uuid, changed_at timestamptz, previous_assignee_name text, new_assignee_name text, changed_by_name text
)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if auth.uid() is null then raise exception 'Authentication required' using errcode='42501'; end if;
  if not exists(select 1 from public.email_message_assignments a where a.id=_assignment_id and
    (public.is_global_admin(auth.uid()) or public.can_manage_mailboxes(auth.uid()) or public.user_has_permission(auth.uid(),'admin:assign_email') or a.assigned_to=auth.uid())
    and (public.user_mailbox_access(auth.uid(),a.mailbox_email,'gmail') or public.user_mailbox_access(auth.uid(),a.mailbox_email,'resend'))) then
    raise exception 'Not authorised to view this assignment history' using errcode='42501';
  end if;
  return query
  select h.id,h.assignment_id,h.mailbox_email,h.message_source,h.message_id,h.action,h.previous_assignee,h.new_assignee,
    h.previous_status,h.new_status,h.changed_by,h.changed_at,
    nullif(trim(concat_ws(' ', previous_profile.first_name, previous_profile.last_name)), ''),
    nullif(trim(concat_ws(' ', next_profile.first_name, next_profile.last_name)), ''),
    nullif(trim(concat_ws(' ', actor_profile.first_name, actor_profile.last_name)), '')
  from public.email_message_assignment_history h
  left join public.profiles previous_profile on previous_profile.id=h.previous_assignee
  left join public.profiles next_profile on next_profile.id=h.new_assignee
  left join public.profiles actor_profile on actor_profile.id=h.changed_by
  where h.assignment_id=_assignment_id order by h.changed_at desc;
end $$;
revoke all on function public.get_email_message_assignment_history(uuid) from public, anon;
grant execute on function public.get_email_message_assignment_history(uuid) to authenticated;
