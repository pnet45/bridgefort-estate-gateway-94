-- Remove the legacy permissive profile-update policy and enforce the canonical
-- Bridgefort role boundary. Global Admin means active Admin-Dir, $Admin, or
-- Manager entries in admin_roles. IT Admin receives the same profile-maintenance
-- capability, but is not promoted to Global Admin by this policy.
begin;

create or replace function public.can_manage_user_accounts()
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select auth.uid() is not null
    and (
      public.is_global_admin(auth.uid())
      or exists (
        select 1
        from public.admin_roles ar
        where ar.user_id = auth.uid()
          and ar.role_name = 'admin_it'
          and (ar.expires_at is null or ar.expires_at > now())
      )
    );
$function$;

revoke all on function public.can_manage_user_accounts() from public, anon;
grant execute on function public.can_manage_user_accounts() to authenticated, service_role;

drop policy if exists "Authorized admins can update all profiles" on public.profiles;
drop policy if exists "Admins can update all profiles" on public.profiles;
drop policy if exists "Global and IT admins can update all profiles" on public.profiles;

-- Keep one explicit administrative update policy. Self-service profile updates
-- and read policies remain untouched.
create policy "Global and IT admins can update all profiles"
on public.profiles
for update
to authenticated
using (public.can_manage_user_accounts())
with check (public.can_manage_user_accounts());

comment on function public.can_manage_user_accounts() is
'Allows active Admin-Dir, $Admin (super_admin), Manager, and IT Admin admin_roles entries to perform administrative profile updates.';

commit;
