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
