-- Static security assertions for Global Admin role alignment and profile updates.
do $$
declare
  v_definition text;
  v_policy record;
begin
  select pg_get_functiondef('public.is_global_admin(uuid)'::regprocedure)
    into v_definition;
  if position('admin_dir' in v_definition) = 0
     or position('super_admin' in v_definition) = 0
     or position('manager' in v_definition) = 0 then
    raise exception 'is_global_admin must recognize Admin-Dir, $Admin, and manager';
  end if;

  select * into v_policy
  from pg_policies
  where schemaname = 'public'
    and tablename = 'profiles'
    and policyname = 'Global and IT admins can update all profiles';
  if not found then
    raise exception 'Expected restricted Global/IT profile update policy';
  end if;
  if position('is_global_admin' in coalesce(v_policy.qual,'')) = 0
     or position('admin_it' in coalesce(v_policy.qual,'')) = 0
     or position('is_global_admin' in coalesce(v_policy.with_check,'')) = 0
     or position('admin_it' in coalesce(v_policy.with_check,'')) = 0 then
    raise exception 'Profile update policy must limit cross-user updates to Global Admin and IT Admin';
  end if;
end $$;
