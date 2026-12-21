-- Align the canonical Global Admin check with Bridgefort's approved role meaning.
-- Global Admin includes Admin-Dir, $Admin (super_admin), and manager.
-- IT Admin receives only the additional profile-maintenance capability.
begin;

create or replace function public.is_global_admin(_user_id uuid default auth.uid())
returns boolean
language sql
stable
security definer
set search_path = 'public'
as $function$
  select case
    when auth.uid() is not null and auth.uid() <> _user_id then false
    else exists (
      select 1
      from public.admin_roles ar
      where ar.user_id = _user_id
        and ar.role_name in ('admin_dir','super_admin','manager')
        and (ar.expires_at is null or ar.expires_at > now())
    )
  end;
$function$;


-- The earlier CRM migration is already installed in production. Replace both
-- routines here so the production function bodies receive the same role fix.
create or replace function private.crm_choose_lead_assignee()
returns uuid
language sql
stable
security definer
set search_path = ''
as $crm$
  select ar.user_id
  from public.admin_roles ar
  join public.profiles p on p.id = ar.user_id
  where ar.role_name in (
    'admin','super_admin','admin_dir','admin_adm','admin_acct',
    'admin_sales','admin_cs','admin_legal','admin_it','manager'
  )
    and (ar.expires_at is null or ar.expires_at > now())
    and (nullif(trim(p.first_name),'') is not null or nullif(trim(p.last_name),'') is not null)
  group by ar.user_id
  order by
    (select count(*) from public.crm_leads l
      where l.assigned_to = ar.user_id and l.status not in ('won','lost')),
    ar.user_id
  limit 1
$crm$;

create or replace function public.auto_assign_unassigned_crm_leads()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $crm$
declare
  v_lead record;
  v_assignee uuid;
  v_count integer := 0;
begin
  if auth.uid() is null or not public.is_global_admin(auth.uid()) then
    raise exception 'Global Admin access required' using errcode = '42501';
  end if;

  perform pg_advisory_xact_lock(hashtext('bridgefort-crm-lead-assignment'));
  for v_lead in
    select id from public.crm_leads
    where assigned_to is null
    order by created_at asc, id asc
    for update
  loop
    v_assignee := private.crm_choose_lead_assignee();
    exit when v_assignee is null;
    update public.crm_leads set assigned_to = v_assignee, updated_at = now()
      where id = v_lead.id and assigned_to is null;
    if found then
      perform private.queue_crm_lead_assignment_email(v_lead.id, v_assignee);
      v_count := v_count + 1;
    end if;
  end loop;
  return jsonb_build_object('assigned_count', v_count);
end;
$;

revoke all on function private.crm_choose_lead_assignee() from public, anon, authenticated;
revoke all on function public.auto_assign_unassigned_crm_leads() from public, anon;
grant execute on function public.auto_assign_unassigned_crm_leads() to authenticated;

drop policy if exists "Admins can update all profiles" on public.profiles;
create policy "Global and IT admins can update all profiles"
on public.profiles
for update
to authenticated
using (
  public.is_global_admin()
  or exists (
    select 1
    from public.admin_roles ar
    where ar.user_id = auth.uid()
      and ar.role_name = 'admin_it'
      and (ar.expires_at is null or ar.expires_at > now())
  )
)
with check (
  public.is_global_admin()
  or exists (
    select 1
    from public.admin_roles ar
    where ar.user_id = auth.uid()
      and ar.role_name = 'admin_it'
      and (ar.expires_at is null or ar.expires_at > now())
  )
);

commit;
