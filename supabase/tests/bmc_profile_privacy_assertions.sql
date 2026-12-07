-- Disposable PostgreSQL privacy regression test for spouse/joint-purchaser data.
\set ON_ERROR_STOP on

insert into public.profile_household_details (user_id, spouse_name, spouse_email)
values ('11111111-1111-4111-8111-111111111111', 'Private Spouse', 'private@example.test')
on conflict (user_id) do update set spouse_name=excluded.spouse_name, spouse_email=excluded.spouse_email;

do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema='public' and table_name='profiles'
      and column_name in ('spouse_phone','spouse_email','spouse_address','is_joint_purchase',
        'joint_purchaser_name','joint_purchaser_phone','joint_purchaser_email','joint_purchaser_relationship')
  ) then
    raise exception 'Sensitive spouse/joint-purchaser columns remain on public profiles';
  end if;
  if not exists (
    select 1 from pg_class c join pg_namespace n on n.oid=c.relnamespace
    where n.nspname='public' and c.relname='profile_household_details' and c.relrowsecurity
  ) then
    raise exception 'Household details table must have RLS enabled';
  end if;
end;
$$;

-- A different authenticated user must not see another user's household row.
set role authenticated;
select set_config('request.jwt.claim.sub', '22222222-2222-4222-8222-222222222222', false);
select set_config('test.permission', '', false);
do $$
begin
  if (select count(*) from public.profile_household_details) <> 0 then
    raise exception 'A non-owner can read another user household details';
  end if;
end;
$$;

-- The owner can still read their own household details.
select set_config('request.jwt.claim.sub', '11111111-1111-4111-8111-111111111111', false);
do $$
begin
  if (select count(*) from public.profile_household_details) <> 1 then
    raise exception 'The owner cannot read their own household details';
  end if;
end;
$$;
-- Only an explicitly authorised admin may read household details.
select set_config('request.jwt.claim.sub', '22222222-2222-4222-8222-222222222222', false);
select set_config('test.permission', 'admin:manage_documentation', false);
do $admin_read_test$
begin
  if (select count(*) from public.profile_household_details) <> 0 then
    raise exception 'An admin without user-profile permission can read household details';
  end if;
end;
$admin_read_test$;

select set_config('test.permission', 'admin:view_users', false);
do $admin_update_test$
declare
  affected_rows integer;
begin
  if (select count(*) from public.profile_household_details) <> 1 then
    raise exception 'An authorised user-profile admin cannot read household details';
  end if;

  update public.profile_household_details
  set spouse_name = 'Unauthorised Admin Change'
  where user_id = '11111111-1111-4111-8111-111111111111';
  get diagnostics affected_rows = row_count;
  if affected_rows <> 0 then
    raise exception 'An admin changed another user household details without owner authority';
  end if;
end;
$admin_update_test$;
reset role;
