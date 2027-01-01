-- Canonical BMC membership plans and direct recruitment commission ledger.
-- Deliberately independent from legacy BH-Realtors mlm_* tables and wallets.
-- This migration seeds plan definitions only; paid plan prices remain admin-configured.
-- No historical BH-Realtors packages, purchases, sponsors or commissions are rewritten.

create table if not exists public.bmc_membership_packages (
  package_code text primary key check (package_code in ('free','associate','gold','bronze')),
  package_name text not null,
  price numeric(14,2) not null default 0 check (price >= 0),
  is_active boolean not null default true,
  sort_order integer not null,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null,
  constraint bmc_membership_free_is_zero check (package_code <> 'free' or price = 0)
);

insert into public.bmc_membership_packages(package_code,package_name,price,is_active,sort_order)
values
  ('free','Free',0,true,1),
  ('associate','Associate',0,true,2),
  ('gold','Gold',0,true,3),
  ('bronze','Bronze',0,true,4)
on conflict (package_code) do update
set package_name=excluded.package_name,
    sort_order=excluded.sort_order;

create table if not exists public.bmc_memberships (
  user_id uuid primary key references auth.users(id) on delete restrict,
  package_code text not null default 'free' references public.bmc_membership_packages(package_code),
  activated_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- A BMC identity starts on Free. Existing BMC identities are backfilled without
-- touching profiles.current_package or legacy BH-Realtors membership.
insert into public.bmc_memberships(user_id,package_code)
select bmc_users.user_id,'free'
from (
  select user_id from public.bmc_identity_referral_codes
  union
  select user_id from public.bmc_partner_divisions
  union
  select user_id from public.bmc_identity_kyc
) bmc_users
on conflict (user_id) do nothing;

create or replace function public.ensure_bmc_free_membership()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.bmc_memberships(user_id,package_code)
  values(new.user_id,'free')
  on conflict (user_id) do nothing;
  return new;
end;
$$;
revoke all on function public.ensure_bmc_free_membership() from public,anon,authenticated;
drop trigger if exists bmc_identity_default_free_membership on public.bmc_identity_referral_codes;
create trigger bmc_identity_default_free_membership
after insert on public.bmc_identity_referral_codes
for each row execute function public.ensure_bmc_free_membership();

drop trigger if exists bmc_division_default_free_membership on public.bmc_partner_divisions;
create trigger bmc_division_default_free_membership
after insert on public.bmc_partner_divisions
for each row execute function public.ensure_bmc_free_membership();

create table if not exists public.bmc_membership_purchases (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete restrict,
  package_code text not null references public.bmc_membership_packages(package_code),
  package_price_snapshot numeric(14,2) not null check (package_price_snapshot > 0),
  paystack_reference text not null unique,
  status text not null default 'pending' check (status in ('pending','completed','failed','refunded')),
  created_at timestamptz not null default now(),
  completed_at timestamptz,
  updated_at timestamptz not null default now()
);
create index if not exists bmc_membership_purchases_owner_idx
on public.bmc_membership_purchases(user_id,created_at desc);

create table if not exists public.bmc_recruitment_commissions (
  id uuid primary key default gen_random_uuid(),
  purchase_id uuid not null unique references public.bmc_membership_purchases(id) on delete restrict,
  referral_attribution_id uuid not null references public.bmc_division_referral_attributions(id) on delete restrict,
  recruiter_user_id uuid not null references auth.users(id) on delete restrict,
  recruited_user_id uuid not null references auth.users(id) on delete restrict,
  package_code text not null check (package_code in ('associate','gold','bronze')),
  package_price_snapshot numeric(14,2) not null check (package_price_snapshot > 0),
  commission_rate numeric(5,2) not null default 5.00 check (commission_rate = 5.00),
  commission_amount numeric(14,2) not null check (commission_amount > 0),
  status text not null default 'locked' check (status in ('locked','earned','paid','reversed')),
  created_at timestamptz not null default now(),
  unlocked_at timestamptz,
  paid_at timestamptz,
  payout_reference text,
  reversed_at timestamptz,
  reversal_reason text,
  constraint bmc_recruitment_not_self check (recruiter_user_id <> recruited_user_id)
);
create index if not exists bmc_recruitment_commissions_owner_idx
on public.bmc_recruitment_commissions(recruiter_user_id,status,created_at desc);

alter table public.bmc_membership_packages enable row level security;
alter table public.bmc_memberships enable row level security;
alter table public.bmc_membership_purchases enable row level security;
alter table public.bmc_recruitment_commissions enable row level security;

revoke all on public.bmc_membership_packages from anon,authenticated;
revoke all on public.bmc_memberships from anon,authenticated;
revoke all on public.bmc_membership_purchases from anon,authenticated;
revoke all on public.bmc_recruitment_commissions from anon,authenticated;
grant select on public.bmc_membership_packages to anon,authenticated;
grant select on public.bmc_memberships,public.bmc_membership_purchases,public.bmc_recruitment_commissions to authenticated;
grant all on public.bmc_membership_packages,public.bmc_memberships,public.bmc_membership_purchases,public.bmc_recruitment_commissions to service_role;

create policy bmc_membership_packages_active_read on public.bmc_membership_packages
for select to anon,authenticated using (is_active is true);
create policy bmc_memberships_owner_read on public.bmc_memberships
for select to authenticated using (user_id=(select auth.uid()) or public.user_has_permission((select auth.uid()),'admin:manage_bmc_partners') or public.user_has_permission((select auth.uid()),'admin:all'));
create policy bmc_membership_purchases_owner_read on public.bmc_membership_purchases
for select to authenticated using (user_id=(select auth.uid()) or public.user_has_permission((select auth.uid()),'admin:manage_bmc_partners') or public.user_has_permission((select auth.uid()),'admin:all'));
create policy bmc_recruitment_commissions_owner_read on public.bmc_recruitment_commissions
for select to authenticated using (recruiter_user_id=(select auth.uid()) or public.user_has_permission((select auth.uid()),'admin:manage_bmc_partners') or public.user_has_permission((select auth.uid()),'admin:all'));

create or replace function public.admin_update_bmc_membership_price(_package_code text,_price numeric)
returns public.bmc_membership_packages
language plpgsql
security definer
set search_path = ''
as $$
declare result_row public.bmc_membership_packages;
begin
  if auth.uid() is null or not (
    public.user_has_permission(auth.uid(),'admin:manage_bmc_partners')
    or public.user_has_permission(auth.uid(),'admin:all')
  ) then raise exception 'BMC partner management permission required'; end if;
  if _package_code not in ('associate','gold','bronze') then
    raise exception 'Only paid BMC plans have configurable prices'; end if;
  if _price is null or _price <= 0 or _price > 100000000 then
    raise exception 'Enter a valid positive BMC package price'; end if;
  update public.bmc_membership_packages
  set price=round(_price,2),updated_at=now(),updated_by=auth.uid()
  where package_code=_package_code and is_active is true
  returning * into result_row;
  if result_row.package_code is null then raise exception 'Active BMC package not found'; end if;
  return result_row;
end;
$$;
revoke all on function public.admin_update_bmc_membership_price(text,numeric) from public,anon;
grant execute on function public.admin_update_bmc_membership_price(text,numeric) to authenticated;

create or replace function public.create_bmc_membership_purchase(_package_code text)
returns table(purchase_id uuid,paystack_reference text,amount numeric,package_name text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  package_row public.bmc_membership_packages;
  purchase_row public.bmc_membership_purchases;
begin
  if actor is null then raise exception 'Authentication required'; end if;
  if not exists(select 1 from public.bmc_identity_referral_codes c where c.user_id=actor) then
    raise exception 'A registered BMC identity is required to purchase a BMC plan'; end if;
  if _package_code not in ('associate','gold','bronze') then
    raise exception 'Select a paid BMC plan'; end if;
  select * into package_row from public.bmc_membership_packages
  where package_code=_package_code and is_active is true for share;
  if not found or package_row.price <= 0 then
    raise exception 'This BMC plan is not yet available for payment. Contact an administrator.'; end if;
  if exists(select 1 from public.bmc_membership_purchases p where p.user_id=actor and p.status='pending') then
    raise exception 'You already have a pending BMC plan payment. Complete or resolve it before starting another.'; end if;
  insert into public.bmc_membership_purchases(user_id,package_code,package_price_snapshot,paystack_reference)
  values(actor,package_row.package_code,package_row.price,'BMC-MEM-'||upper(replace(gen_random_uuid()::text,'-','')))
  returning * into purchase_row;
  return query select purchase_row.id,purchase_row.paystack_reference,purchase_row.package_price_snapshot,package_row.package_name;
end;
$$;
revoke all on function public.create_bmc_membership_purchase(text) from public,anon;
grant execute on function public.create_bmc_membership_purchase(text) to authenticated;

create or replace function public.complete_bmc_membership_purchase(_paystack_reference text,_paid_amount numeric)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  purchase_row public.bmc_membership_purchases;
begin
  select * into purchase_row from public.bmc_membership_purchases
  where paystack_reference=_paystack_reference for update;
  if not found then raise exception 'BMC membership purchase not found'; end if;
  if purchase_row.status='completed' then return purchase_row.id; end if;
  if purchase_row.status<>'pending' then raise exception 'BMC membership purchase is not pending'; end if;
  if _paid_amount is null or abs(_paid_amount-purchase_row.package_price_snapshot)>1 then
    raise exception 'Verified payment amount does not match the saved BMC package price'; end if;
  update public.bmc_membership_purchases
  set status='completed',completed_at=now(),updated_at=now()
  where id=purchase_row.id;
  return purchase_row.id;
end;
$$;
revoke all on function public.complete_bmc_membership_purchase(text,numeric) from public,anon,authenticated;
grant execute on function public.complete_bmc_membership_purchase(text,numeric) to service_role;

create or replace function public.apply_bmc_membership_purchase()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  attribution public.bmc_division_referral_attributions;
  recruiter_count integer;
  recruiter_package text;
begin
  if new.status is distinct from 'completed' or old.status='completed' then return new; end if;

  insert into public.bmc_memberships(user_id,package_code,activated_at,updated_at)
  values(new.user_id,new.package_code,now(),now())
  on conflict(user_id) do update
    set package_code=excluded.package_code,activated_at=now(),updated_at=now();

  select count(distinct a.referrer_user_id) into recruiter_count
  from public.bmc_division_referral_attributions a
  where a.referred_user_id=new.user_id and a.source_type in ('signup','profile');
  if recruiter_count > 1 then
    raise exception 'Conflicting BMC recruitment attribution requires administrator review';
  elsif recruiter_count = 0 then
    return new;
  end if;

  select a.* into attribution
  from public.bmc_division_referral_attributions a
  where a.referred_user_id=new.user_id and a.source_type in ('signup','profile')
  order by a.created_at asc limit 1 for share;

  if attribution.referrer_user_id=new.user_id then return new; end if;
  insert into public.bmc_memberships(user_id,package_code)
  values(attribution.referrer_user_id,'free') on conflict(user_id) do nothing;
  select m.package_code into recruiter_package from public.bmc_memberships m
  where m.user_id=attribution.referrer_user_id;

  insert into public.bmc_recruitment_commissions(
    purchase_id,referral_attribution_id,recruiter_user_id,recruited_user_id,
    package_code,package_price_snapshot,commission_rate,commission_amount,status,unlocked_at
  ) values(
    new.id,attribution.id,attribution.referrer_user_id,new.user_id,
    new.package_code,new.package_price_snapshot,5.00,
    round(new.package_price_snapshot*0.05,2),
    case when recruiter_package='free' then 'locked' else 'earned' end,
    case when recruiter_package='free' then null else now() end
  ) on conflict(purchase_id) do nothing;

  return new;
end;
$$;
revoke all on function public.apply_bmc_membership_purchase() from public,anon,authenticated;
drop trigger if exists bmc_apply_membership_purchase on public.bmc_membership_purchases;
create trigger bmc_apply_membership_purchase
after update of status on public.bmc_membership_purchases
for each row execute function public.apply_bmc_membership_purchase();

-- A recruiter moving from Free to any paid BMC plan unlocks all previously
-- locked direct-recruit commissions. Sales commissions remain in their own ledger.
create or replace function public.unlock_bmc_recruitment_commissions()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.package_code <> 'free' and old.package_code='free' then
    update public.bmc_recruitment_commissions
    set status='earned',unlocked_at=now()
    where recruiter_user_id=new.user_id and status='locked';
  end if;
  return new;
end;
$$;
revoke all on function public.unlock_bmc_recruitment_commissions() from public,anon,authenticated;
drop trigger if exists bmc_unlock_recruitment_commissions on public.bmc_memberships;
create trigger bmc_unlock_recruitment_commissions
after update of package_code on public.bmc_memberships
for each row execute function public.unlock_bmc_recruitment_commissions();

create or replace function public.get_my_bmc_membership_summary()
returns table(package_code text,package_name text,locked_commission numeric,earned_commission numeric,paid_commission numeric,recruitment_count bigint)
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  return query
  select m.package_code,p.package_name,
    coalesce(sum(c.commission_amount) filter(where c.status='locked'),0),
    coalesce(sum(c.commission_amount) filter(where c.status='earned'),0),
    coalesce(sum(c.commission_amount) filter(where c.status='paid'),0),
    (select count(distinct a.referred_user_id) from public.bmc_division_referral_attributions a
      where a.referrer_user_id=auth.uid() and a.source_type in ('signup','profile'))
  from public.bmc_memberships m
  join public.bmc_membership_packages p on p.package_code=m.package_code
  left join public.bmc_recruitment_commissions c on c.recruiter_user_id=m.user_id
  where m.user_id=auth.uid()
  group by m.package_code,p.package_name;
end;
$$;
revoke all on function public.get_my_bmc_membership_summary() from public,anon;
grant execute on function public.get_my_bmc_membership_summary() to authenticated;

comment on table public.bmc_membership_packages is
'Four canonical BMC membership plans: Free, Associate, Gold and Bronze. Independent of legacy BH-Realtors packages.';
comment on table public.bmc_recruitment_commissions is
'Direct-only 5% BMC recruitment commission on completed Associate, Gold or Bronze purchases. Separate from BMC sales commission and legacy BH-Realtors MLM.';
