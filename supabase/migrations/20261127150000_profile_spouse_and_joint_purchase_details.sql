-- Keep spouse and joint-purchaser contact details outside the broadly visible
-- profiles table. Access is restricted to the authenticated account owner.
-- This migration is pending release review; no production data has been changed.

create table if not exists public.profile_purchase_parties (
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

comment on table public.profile_purchase_parties is
  'Private spouse and joint-purchaser details; visible only to the owning authenticated customer through RLS.';
comment on column public.profile_purchase_parties.is_joint_purchase is
  'Whether the customer intends a property subscription or purchase to be jointly owned.';

-- Preserve any previously collected spouse name from the profile record.
insert into public.profile_purchase_parties (user_id, spouse_name)
select p.id, p.spouse_name
from public.profiles p
where nullif(trim(coalesce(p.spouse_name, '')), '') is not null
on conflict (user_id) do update
set spouse_name = coalesce(public.profile_purchase_parties.spouse_name, excluded.spouse_name),
    updated_at = now();

alter table public.profiles drop column if exists spouse_name;

alter table public.profile_purchase_parties enable row level security;
revoke all on public.profile_purchase_parties from anon, public;
grant select, insert, update on public.profile_purchase_parties to authenticated;

drop policy if exists profile_purchase_parties_select_own on public.profile_purchase_parties;
create policy profile_purchase_parties_select_own
  on public.profile_purchase_parties for select to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists profile_purchase_parties_insert_own on public.profile_purchase_parties;
create policy profile_purchase_parties_insert_own
  on public.profile_purchase_parties for insert to authenticated
  with check (user_id = (select auth.uid()));

drop policy if exists profile_purchase_parties_update_own on public.profile_purchase_parties;
create policy profile_purchase_parties_update_own
  on public.profile_purchase_parties for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
