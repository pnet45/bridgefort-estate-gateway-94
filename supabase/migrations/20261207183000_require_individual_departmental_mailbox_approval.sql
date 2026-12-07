-- Departmental mailbox policy: role matrices define the maximum allowed scope;
-- an active per-user admin_mailboxes row is still required for access.
--
-- Preserve the global-admin break-glass path. Do not grant mailbox access merely
-- because a user holds admin_dir, admin:all, or a departmental role.
create or replace function public.user_mailbox_access(
  _user_id uuid,
  _mailbox_email text,
  _provider text default 'gmail'
)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select case
    when auth.uid() is null and coalesce(auth.role(), '') <> 'service_role' then false
    when auth.uid() is not null and _user_id <> auth.uid()
      and not public.is_global_admin(auth.uid())
      and not public.user_has_permission(auth.uid(), 'admin:manage_permissions')
    then false
    when public.is_global_admin(_user_id) then true
    else exists (
      select 1
      from public.admin_mailboxes am
      where am.user_id = _user_id
        and lower(am.mailbox_email) = lower(_mailbox_email)
        and lower(am.mailbox_provider) = lower(coalesce(_provider, 'gmail'))
        and am.status = 'active'
        and (
          not exists (
            select 1
            from public.admin_roles ar
            where ar.user_id = _user_id
              and (ar.expires_at is null or ar.expires_at > now())
              and ar.role_name in (
                'admin_acct',
                'admin_adm',
                'admin_cs',
                'admin_it',
                'admin_legal',
                'admin_sales'
              )
          )
          or exists (
            select 1
            from public.admin_roles ar
            join public.role_default_mailboxes rdm
              on rdm.role_name = ar.role_name
            where ar.user_id = _user_id
              and (ar.expires_at is null or ar.expires_at > now())
              and ar.role_name in (
                'admin_acct',
                'admin_adm',
                'admin_cs',
                'admin_it',
                'admin_legal',
                'admin_sales'
              )
              and lower(rdm.mailbox_email) = lower(am.mailbox_email)
              and lower(rdm.mailbox_provider) = lower(am.mailbox_provider)
          )
        )
    )
  end;
$$;

revoke all on function public.user_mailbox_access(uuid, text, text) from public, anon;
grant execute on function public.user_mailbox_access(uuid, text, text) to authenticated, service_role;


-- The mailbox picker must use the same per-user authorization rule. A broad
-- admin:all permission may not turn the picker into an implicit mailbox grant.
create or replace function public.get_available_mailboxes(_user_id uuid)
returns table(mailbox_email text, mailbox_provider text, is_connected boolean)
language sql
stable
security definer
set search_path = public
as $function$
  select
    m.mailbox_email,
    m.mailbox_provider,
    case
      when lower(m.mailbox_provider) <> 'gmail' then true
      else exists (
        select 1
        from public.gmail_oauth_tokens t
        where t.mailbox_id = m.mailbox_id
          and t.is_active = true
          and exists (
            select 1
            from public.admin_mailboxes a
            cross join lateral regexp_split_to_table(
              coalesce(a.provider_account_id, ''), '[,;[:space:]]+'
            ) assigned(account)
            where a.id = m.mailbox_id
              and a.status = 'active'
              and lower(a.mailbox_provider) = 'gmail'
              and lower(trim(assigned.account)) = lower(t.google_account_email)
          )
      )
    end as is_connected
  from (
    select distinct am.id as mailbox_id, am.mailbox_email, am.mailbox_provider
    from public.admin_mailboxes am
    where am.status = 'active'
      and public.user_mailbox_access(_user_id, am.mailbox_email, am.mailbox_provider)
  ) m
  where auth.uid() is not null
    and (
      _user_id = auth.uid()
      or public.is_global_admin(auth.uid())
      or public.user_has_permission(auth.uid(), 'admin:manage_permissions')
    )
  order by m.mailbox_email, m.mailbox_provider;
$function$;

-- Enforce the departmental maximum when creating or materially changing an
-- active individual assignment. Existing out-of-matrix rows are deliberately
-- preserved for review; they remain inaccessible to departmental users until
-- an authorised administrator corrects the assignment or the policy matrix.
-- Unrelated edits (e.g. Google identity maintenance) do not rewrite rows.
create or replace function public.enforce_departmental_mailbox_assignment_limit()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  has_department_role boolean;
  within_department_matrix boolean;
begin
  if new.status <> 'active' then
    return new;
  end if;

  if public.is_global_admin(new.user_id) then
    return new;
  end if;

  select exists (
    select 1
    from public.admin_roles ar
    where ar.user_id = new.user_id
      and (ar.expires_at is null or ar.expires_at > now())
      and ar.role_name in (
        'admin_acct',
        'admin_adm',
        'admin_cs',
        'admin_it',
        'admin_legal',
        'admin_sales'
      )
  ) into has_department_role;

  if not has_department_role then
    return new;
  end if;

  select exists (
    select 1
    from public.admin_roles ar
    join public.role_default_mailboxes rdm
      on rdm.role_name = ar.role_name
    where ar.user_id = new.user_id
      and (ar.expires_at is null or ar.expires_at > now())
      and ar.role_name in (
        'admin_acct',
        'admin_adm',
        'admin_cs',
        'admin_it',
        'admin_legal',
        'admin_sales'
      )
      and lower(rdm.mailbox_email) = lower(new.mailbox_email)
      and lower(rdm.mailbox_provider) = lower(new.mailbox_provider)
  ) into within_department_matrix;

  if not within_department_matrix then
    raise exception 'Mailbox % (%) is outside the approved departmental mailbox matrix for this administrator',
      new.mailbox_email, new.mailbox_provider
      using errcode = '42501';
  end if;

  return new;
end;
$$;

drop trigger if exists enforce_departmental_mailbox_assignment_limit
  on public.admin_mailboxes;

create trigger enforce_departmental_mailbox_assignment_limit
before insert or update of user_id, mailbox_email, mailbox_provider, status
on public.admin_mailboxes
for each row
execute function public.enforce_departmental_mailbox_assignment_limit();

revoke all on function public.enforce_departmental_mailbox_assignment_limit() from public, anon, authenticated;

-- A user may read their own assignment, but may not self-approve or modify it.
-- Only mailbox managers and the global administrator can change assignments.
drop policy if exists admin_mailboxes_update_authorized on public.admin_mailboxes;

create policy admin_mailboxes_update_authorized
on public.admin_mailboxes
for update
to authenticated
using (
  public.is_global_admin(auth.uid())
  or public.user_has_permission(auth.uid(), 'admin:manage_mailboxes')
)
with check (
  public.is_global_admin(auth.uid())
  or public.user_has_permission(auth.uid(), 'admin:manage_mailboxes')
);

-- Keep the mailbox picker consistent with the same individual-assignment rule.
-- admin:all is not a substitute for an approved per-user mailbox assignment.
create or replace function public.get_available_mailboxes(_user_id uuid)
returns table (
  mailbox_email text,
  mailbox_provider text,
  is_connected boolean
)
language sql
stable
security definer
set search_path = public
as $function$
  select
    m.mailbox_email,
    m.mailbox_provider,
    case
      when lower(m.mailbox_provider) <> 'gmail' then true
      else exists (
        select 1
        from public.gmail_oauth_tokens t
        where t.mailbox_id = m.mailbox_id
          and t.is_active = true
          and exists (
            select 1
            from public.admin_mailboxes a
            cross join lateral regexp_split_to_table(
              coalesce(a.provider_account_id, ''),
              '[,;[:space:]]+'
            ) assigned(account)
            where a.id = m.mailbox_id
              and a.status = 'active'
              and lower(a.mailbox_provider) = 'gmail'
              and lower(trim(assigned.account)) = lower(t.google_account_email)
          )
      )
    end as is_connected
  from (
    select distinct
      am.id as mailbox_id,
      am.mailbox_email,
      am.mailbox_provider
    from public.admin_mailboxes am
    where am.status = 'active'
      and (
        public.is_global_admin(_user_id)
        or (
          am.user_id = _user_id
          and public.user_mailbox_access(_user_id, am.mailbox_email, am.mailbox_provider)
        )
      )
  ) m
  where _user_id = auth.uid()
     or public.is_global_admin(auth.uid())
     or public.user_has_permission(auth.uid(), 'admin:manage_permissions')
  order by m.mailbox_email, m.mailbox_provider;
$function$;

revoke all on function public.get_available_mailboxes(uuid) from public, anon;
grant execute on function public.get_available_mailboxes(uuid) to authenticated, service_role;
