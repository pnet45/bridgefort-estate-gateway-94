-- Financial lifecycle safeguards for canonical BMC membership purchases.
-- Safe follow-up to the unmerged canonical membership migration.

-- Serialize purchase creation per BMC user and enforce at most one pending
-- payment intent even when two requests arrive concurrently.
create unique index if not exists bmc_membership_one_pending_purchase_per_user
on public.bmc_membership_purchases(user_id)
where status = 'pending';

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

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(actor::text,0));

  select * into package_row from public.bmc_membership_packages
  where package_code=_package_code and is_active is true for share;
  if not found or package_row.price <= 0 then
    raise exception 'This BMC plan is not yet available for payment. Contact an administrator'; end if;
  if exists(select 1 from public.bmc_membership_purchases p where p.user_id=actor and p.status='pending') then
    raise exception 'You already have a pending BMC plan payment. Complete or resolve it before starting another'; end if;

  insert into public.bmc_membership_purchases(user_id,package_code,package_price_snapshot,paystack_reference)
  values(actor,package_row.package_code,package_row.price,'BMC-MEM-'||upper(replace(gen_random_uuid()::text,'-','')))
  returning * into purchase_row;
  return query select purchase_row.id,purchase_row.paystack_reference,purchase_row.package_price_snapshot,package_row.package_name;
end;
$$;

create table if not exists public.bmc_recruitment_attribution_reviews (
  purchase_id uuid primary key references public.bmc_membership_purchases(id) on delete restrict,
  recruited_user_id uuid not null references auth.users(id) on delete restrict,
  candidate_referrer_user_ids uuid[] not null,
  attribution_ids uuid[] not null,
  status text not null default 'pending' check (status in ('pending','resolved','dismissed')),
  review_note text,
  created_at timestamptz not null default now(),
  resolved_at timestamptz
);
alter table public.bmc_recruitment_attribution_reviews enable row level security;
revoke all on public.bmc_recruitment_attribution_reviews from anon,authenticated;
grant select on public.bmc_recruitment_attribution_reviews to authenticated;
grant all on public.bmc_recruitment_attribution_reviews to service_role;
drop policy if exists bmc_recruitment_attribution_reviews_admin_read on public.bmc_recruitment_attribution_reviews;
create policy bmc_recruitment_attribution_reviews_admin_read
on public.bmc_recruitment_attribution_reviews
for select to authenticated
using (
  public.user_has_permission((select auth.uid()),'admin:manage_bmc_partners')
  or public.user_has_permission((select auth.uid()),'admin:all')
);

-- A referral conflict must never roll back a verified paid membership.
-- Preserve the conflicting attribution candidates for authorised Admin review,
-- and simply withhold the recruitment commission until that review is resolved.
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
  candidate_referrers uuid[];
  candidate_attributions uuid[];
begin
  if new.status is distinct from 'completed' or old.status='completed' then return new; end if;

  insert into public.bmc_memberships(user_id,package_code,activated_at,updated_at)
  values(new.user_id,new.package_code,now(),now())
  on conflict(user_id) do update
    set package_code=excluded.package_code,activated_at=now(),updated_at=now();

  select count(distinct a.referrer_user_id),
         array_agg(distinct a.referrer_user_id),
         array_agg(a.id order by a.created_at asc)
    into recruiter_count,candidate_referrers,candidate_attributions
  from public.bmc_division_referral_attributions a
  where a.referred_user_id=new.user_id and a.source_type in ('signup','profile');

  if recruiter_count > 1 then
    insert into public.bmc_recruitment_attribution_reviews(
      purchase_id,recruited_user_id,candidate_referrer_user_ids,attribution_ids
    ) values(new.id,new.user_id,candidate_referrers,candidate_attributions)
    on conflict(purchase_id) do nothing;
    return new;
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

-- Refunds reverse the recruitment commission generated by that purchase.
-- If the refunded purchase was the user's latest completed paid plan, restore
-- the preceding completed plan (or Free) and re-lock unpaid recruitment
-- commissions when the user's resulting plan is Free.
create or replace function public.reverse_bmc_membership_purchase_refund()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  fallback_package text;
begin
  if new.status is distinct from 'refunded' or old.status is distinct from 'completed' then
    return new;
  end if;

  update public.bmc_recruitment_commissions
  set status='reversed',
      reversed_at=now(),
      reversal_reason='Underlying BMC membership purchase was refunded'
  where purchase_id=new.id and status in ('locked','earned','paid');

  if not exists (
    select 1 from public.bmc_membership_purchases p
    where p.user_id=new.user_id and p.status='completed' and p.created_at>new.created_at
  ) then
    select p.package_code into fallback_package
    from public.bmc_membership_purchases p
    where p.user_id=new.user_id and p.status='completed' and p.id<>new.id
    order by p.created_at desc limit 1;

    update public.bmc_memberships
    set package_code=coalesce(fallback_package,'free'),updated_at=now(),activated_at=now()
    where user_id=new.user_id and package_code=new.package_code;

    if fallback_package is null then
      update public.bmc_recruitment_commissions
      set status='locked',unlocked_at=null
      where recruiter_user_id=new.user_id and status='earned';
    end if;
  end if;

  return new;
end;
$$;
revoke all on function public.reverse_bmc_membership_purchase_refund() from public,anon,authenticated;
drop trigger if exists bmc_reverse_membership_refund on public.bmc_membership_purchases;
create trigger bmc_reverse_membership_refund
after update of status on public.bmc_membership_purchases
for each row execute function public.reverse_bmc_membership_purchase_refund();

comment on table public.bmc_recruitment_attribution_reviews is
'Admin-only review queue for completed BMC purchases with conflicting direct referral attribution. Paid membership activation is not blocked by referral ambiguity.';


-- Authorised Admins can resolve a conflicting referral only by selecting one
-- of the recorded candidate referrers. Commission is still derived from the
-- immutable completed purchase snapshot.
create or replace function public.admin_resolve_bmc_recruitment_attribution(
  _purchase_id uuid,
  _selected_referrer_user_id uuid,
  _resolution_note text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  review_row public.bmc_recruitment_attribution_reviews;
  purchase_row public.bmc_membership_purchases;
  attribution public.bmc_division_referral_attributions;
  recruiter_package text;
begin
  if auth.uid() is null or not (
    public.user_has_permission(auth.uid(),'admin:manage_bmc_partners')
    or public.user_has_permission(auth.uid(),'admin:all')
  ) then raise exception 'BMC partner management permission required'; end if;
  if _resolution_note is null or length(trim(_resolution_note)) < 5 then
    raise exception 'A review note of at least five characters is required'; end if;

  select * into review_row
  from public.bmc_recruitment_attribution_reviews
  where purchase_id=_purchase_id for update;
  if not found or review_row.status<>'pending' then
    raise exception 'Pending BMC attribution review not found'; end if;
  if not (_selected_referrer_user_id = any(review_row.candidate_referrer_user_ids))
     or _selected_referrer_user_id=review_row.recruited_user_id then
    raise exception 'Selected recruiter is not an eligible attribution candidate'; end if;

  select * into purchase_row
  from public.bmc_membership_purchases
  where id=_purchase_id and status='completed' for share;
  if not found then raise exception 'Completed BMC membership purchase not found'; end if;

  select * into attribution
  from public.bmc_division_referral_attributions
  where id = any(review_row.attribution_ids)
    and referrer_user_id=_selected_referrer_user_id
    and referred_user_id=purchase_row.user_id
    and source_type in ('signup','profile')
  order by created_at asc limit 1;
  if not found then raise exception 'Selected referral attribution record is unavailable'; end if;

  insert into public.bmc_memberships(user_id,package_code)
  values(_selected_referrer_user_id,'free') on conflict(user_id) do nothing;
  select package_code into recruiter_package
  from public.bmc_memberships where user_id=_selected_referrer_user_id;

  insert into public.bmc_recruitment_commissions(
    purchase_id,referral_attribution_id,recruiter_user_id,recruited_user_id,
    package_code,package_price_snapshot,commission_rate,commission_amount,status,unlocked_at
  ) values(
    purchase_row.id,attribution.id,_selected_referrer_user_id,purchase_row.user_id,
    purchase_row.package_code,purchase_row.package_price_snapshot,5.00,
    round(purchase_row.package_price_snapshot*0.05,2),
    case when recruiter_package='free' then 'locked' else 'earned' end,
    case when recruiter_package='free' then null else now() end
  ) on conflict(purchase_id) do nothing;

  update public.bmc_recruitment_attribution_reviews
  set status='resolved',review_note=trim(_resolution_note),resolved_at=now()
  where purchase_id=_purchase_id;
  return _purchase_id;
end;
$$;
revoke all on function public.admin_resolve_bmc_recruitment_attribution(uuid,uuid,text) from public,anon;
grant execute on function public.admin_resolve_bmc_recruitment_attribution(uuid,uuid,text) to authenticated;

-- This RPC is intended for an authorised Admin after a Paystack refund has
-- independently been confirmed. The status trigger performs the ledger and
-- membership reversal atomically with the purchase status change.
create or replace function public.admin_mark_bmc_membership_refunded(
  _paystack_reference text,
  _refund_reason text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  refunded_purchase_id uuid;
begin
  if auth.uid() is null or not (
    public.user_has_permission(auth.uid(),'admin:manage_bmc_partners')
    or public.user_has_permission(auth.uid(),'admin:all')
  ) then raise exception 'BMC partner management permission required'; end if;
  if _refund_reason is null or length(trim(_refund_reason)) < 5 then
    raise exception 'A verified refund reason of at least five characters is required'; end if;

  update public.bmc_membership_purchases
  set status='refunded',updated_at=now()
  where paystack_reference=_paystack_reference and status='completed'
  returning id into refunded_purchase_id;
  if refunded_purchase_id is null then
    raise exception 'Completed BMC membership purchase not found or already refunded'; end if;

  update public.bmc_recruitment_commissions
  set reversal_reason=trim(_refund_reason)
  where purchase_id=refunded_purchase_id and status='reversed';
  return refunded_purchase_id;
end;
$$;
revoke all on function public.admin_mark_bmc_membership_refunded(text,text) from public,anon;
grant execute on function public.admin_mark_bmc_membership_refunded(text,text) to authenticated;
