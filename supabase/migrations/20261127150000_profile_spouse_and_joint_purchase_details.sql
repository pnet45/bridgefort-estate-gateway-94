-- Keep spouse and joint-purchaser information outside the broadly visible
-- profile row. Downline/profile lookup policies must never expose household data.
create table if not exists public.profile_household_details (
  user_id uuid primary key references auth.users(id) on delete cascade,
  spouse_name text,
  spouse_phone text,
  spouse_email text,
  spouse_address text,
  is_joint_purchase boolean not null default false,
  joint_purchaser_name text,
  joint_purchaser_phone text,
  joint_purchaser_email text,
  joint_purchaser_relationship text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.profile_household_details is
  'Restricted spouse and joint-purchaser details; intentionally separated from public-facing profile and downline data.';

alter table public.profile_household_details enable row level security;
revoke all on public.profile_household_details from anon, authenticated;
grant select, insert, update on public.profile_household_details to authenticated;

create policy profile_household_details_select_own_or_authorized_admin
  on public.profile_household_details
  for select to authenticated
  using (
    user_id = (select auth.uid())
    or public.user_has_permission((select auth.uid()), 'admin:view_users'::text)
    or public.user_has_permission((select auth.uid()), 'admin:all'::text)
  );

create policy profile_household_details_insert_own
  on public.profile_household_details
  for insert to authenticated
  with check (user_id = (select auth.uid()));

create policy profile_household_details_update_own
  on public.profile_household_details
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- Preserve any existing spouse name while moving it behind the restricted
-- household-data policy. The old profile column remains for compatibility
-- but is cleared so downline/profile readers cannot retrieve this value.
insert into public.profile_household_details (user_id, spouse_name)
select id, spouse_name
from public.profiles
where nullif(trim(spouse_name), '') is not null
on conflict (user_id) do update
set spouse_name = coalesce(
  nullif(trim(public.profile_household_details.spouse_name), ''),
  excluded.spouse_name
),
updated_at = now();

update public.profiles
set spouse_name = null
where spouse_name is not null;

