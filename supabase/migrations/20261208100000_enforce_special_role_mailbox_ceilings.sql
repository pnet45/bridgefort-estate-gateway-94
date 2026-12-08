-- Enforce explicit mailbox assignment ceilings for the two non-departmental
-- administrative roles. Every mailbox still requires a direct user assignment.
-- A user holding both roles receives the higher admin_dir ceiling (12).
-- Global administrators retain the separate break-glass exception.

create or replace function public.enforce_special_role_mailbox_ceiling()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  mailbox_ceiling integer;
  active_assignments integer;
begin
  if new.status <> 'active' or public.is_global_admin(new.user_id) then
    return new;
  end if;

  select max(case ar.role_name
    when 'admin' then 5
    when 'admin_dir' then 12
    else null
  end)
  into mailbox_ceiling
  from public.admin_roles ar
  where ar.user_id = new.user_id
    and (ar.expires_at is null or ar.expires_at > now())
    and ar.role_name in ('admin', 'admin_dir');

  if mailbox_ceiling is null then
    return new;
  end if;

  -- Serialize assignment changes per administrator to prevent concurrent
  -- requests from exceeding the ceiling.
  perform pg_advisory_xact_lock(hashtext(new.user_id::text));

  select count(*)::integer
  into active_assignments
  from public.admin_mailboxes am
  where am.user_id = new.user_id
    and am.status = 'active'
    and am.id <> new.id;

  if active_assignments >= mailbox_ceiling then
    raise exception 'Mailbox assignment limit reached for role % (maximum % active mailboxes)',
      case when mailbox_ceiling = 12 then 'admin_dir' else 'admin' end,
      mailbox_ceiling
      using errcode = '42501';
  end if;

  return new;
end;
$$;

drop trigger if exists enforce_special_role_mailbox_ceiling
  on public.admin_mailboxes;

create trigger enforce_special_role_mailbox_ceiling
before insert or update of user_id, mailbox_email, mailbox_provider, status
on public.admin_mailboxes
for each row
execute function public.enforce_special_role_mailbox_ceiling();

revoke all on function public.enforce_special_role_mailbox_ceiling()
  from public, anon, authenticated;

-- Do not allow granting/upgrading a special role to silently place an
-- administrator above the applicable ceiling.
create or replace function public.enforce_special_role_ceiling_on_role_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  mailbox_ceiling integer;
  active_assignments integer;
begin
  perform pg_advisory_xact_lock(hashtext(new.user_id::text));

  select max(case role_rows.role_name
    when 'admin' then 5
    when 'admin_dir' then 12
    else null
  end)
  into mailbox_ceiling
  from (
    select ar.role_name
    from public.admin_roles ar
    where ar.user_id = new.user_id
      and ar.id <> new.id
      and (ar.expires_at is null or ar.expires_at > now())
      and ar.role_name in ('admin', 'admin_dir')
    union all
    select new.role_name
    where new.role_name in ('admin', 'admin_dir')
      and (new.expires_at is null or new.expires_at > now())
  ) role_rows;

  if mailbox_ceiling is null then
    return new;
  end if;

  select count(*)::integer
  into active_assignments
  from public.admin_mailboxes am
  where am.user_id = new.user_id
    and am.status = 'active';

  if active_assignments > mailbox_ceiling then
    raise exception 'Cannot grant role %: administrator already has % active mailbox assignments (maximum %)',
      new.role_name, active_assignments, mailbox_ceiling
      using errcode = '42501';
  end if;

  return new;
end;
$$;

drop trigger if exists enforce_special_role_ceiling_on_role_change
  on public.admin_roles;

create trigger enforce_special_role_ceiling_on_role_change
before insert or update of user_id, role_name, expires_at
on public.admin_roles
for each row
execute function public.enforce_special_role_ceiling_on_role_change();

revoke all on function public.enforce_special_role_ceiling_on_role_change()
  from public, anon, authenticated;

comment on function public.enforce_special_role_mailbox_ceiling() is
  'Enforces 5 active individual mailbox assignments for admin and 12 for admin_dir; no blanket access is granted.';
