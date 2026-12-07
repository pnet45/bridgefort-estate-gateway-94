-- Move spouse and joint-purchaser data out of broadly readable profiles.
-- Preserve existing customer data while enforcing owner-scoped row access.

create table if not exists public.profile_relationship_details (
  user_id uuid primary key references public.profiles(id) on delete cascade,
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

insert into public.profile_relationship_details (
  user_id, spouse_name, spouse_phone, spouse_email, spouse_address,
  is_joint_purchase, joint_purchaser_name, joint_purchaser_phone,
  joint_purchaser_email, joint_purchaser_relationship
)
select
  id, spouse_name, spouse_phone, spouse_email, spouse_address,
  coalesce(is_joint_purchase, false), joint_purchaser_name,
  joint_purchaser_phone, joint_purchaser_email,
  joint_purchaser_relationship
from public.profiles
on conflict (user_id) do update set
  spouse_name = excluded.spouse_name,
  spouse_phone = excluded.spouse_phone,
  spouse_email = excluded.spouse_email,
  spouse_address = excluded.spouse_address,
  is_joint_purchase = excluded.is_joint_purchase,
  joint_purchaser_name = excluded.joint_purchaser_name,
  joint_purchaser_phone = excluded.joint_purchaser_phone,
  joint_purchaser_email = excluded.joint_purchaser_email,
  joint_purchaser_relationship = excluded.joint_purchaser_relationship,
  updated_at = now();

alter table public.profile_relationship_details enable row level security;
revoke all on public.profile_relationship_details from public, anon, authenticated;
grant select, insert, update on public.profile_relationship_details to authenticated;

drop policy if exists "Users can read their own relationship details" on public.profile_relationship_details;
create policy "Users can read their own relationship details"
  on public.profile_relationship_details for select to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists "Users can insert their own relationship details" on public.profile_relationship_details;
create policy "Users can insert their own relationship details"
  on public.profile_relationship_details for insert to authenticated
  with check (user_id = (select auth.uid()));

drop policy if exists "Users can update their own relationship details" on public.profile_relationship_details;
create policy "Users can update their own relationship details"
  on public.profile_relationship_details for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

alter table public.profiles
  drop column if exists spouse_name,
  drop column if exists spouse_phone,
  drop column if exists spouse_email,
  drop column if exists spouse_address,
  drop column if exists is_joint_purchase,
  drop column if exists joint_purchaser_name,
  drop column if exists joint_purchaser_phone,
  drop column if exists joint_purchaser_email,
  drop column if exists joint_purchaser_relationship;

comment on table public.profile_relationship_details is
  'Private customer spouse and joint-purchaser details. Authenticated users can access only their own row.';
