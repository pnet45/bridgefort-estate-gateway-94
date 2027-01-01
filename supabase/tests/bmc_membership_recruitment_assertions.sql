-- Canonical BMC membership and direct recruitment commission regression tests.
-- Runs only in the disposable BMC PostgreSQL fixture.
\set ON_ERROR_STOP on

insert into auth.users(id,email,raw_user_meta_data) values
 ('99999999-9999-4999-8999-999999999901','bmc-plan-admin@example.test','{}'::jsonb),
 ('99999999-9999-4999-8999-999999999902','bmc-plan-recruiter@example.test','{}'::jsonb),
 ('99999999-9999-4999-8999-999999999903','bmc-plan-recruit@example.test','{}'::jsonb);

select public.ensure_bmc_identity_referral_code('99999999-9999-4999-8999-999999999902');
select public.ensure_bmc_identity_referral_code('99999999-9999-4999-8999-999999999903');

do $$
begin
  if (select count(*) from public.bmc_memberships
      where user_id in ('99999999-9999-4999-8999-999999999902','99999999-9999-4999-8999-999999999903')
        and package_code='free') <> 2 then
    raise exception 'Every new BMC identity must start on Free';
  end if;
  if (select count(*) from public.bmc_membership_packages) <> 4 then
    raise exception 'The BMC catalogue must contain exactly four canonical plans';
  end if;
  if exists(select 1 from public.bmc_membership_packages where package_code='classic_gold') then
    raise exception 'Legacy Classic Gold must not appear as a fifth canonical BMC plan';
  end if;
end;
$$;

insert into public.bmc_division_referral_attributions(
  referral_code_id,division,referrer_user_id,referred_user_id,source_type,source_record_id
)
select c.id,'homes','99999999-9999-4999-8999-999999999902',
       '99999999-9999-4999-8999-999999999903','signup',
       '99999999-9999-4999-8999-999999999903'
from public.bmc_division_referral_codes c
where c.user_id='99999999-9999-4999-8999-999999999902'
  and c.division='homes'
limit 1;

select set_config('request.jwt.claim.sub','99999999-9999-4999-8999-999999999901',false);
select set_config('test.permission','admin:manage_bmc_partners',false);
select public.admin_update_bmc_membership_price('associate',20000);

select set_config('request.jwt.claim.sub','99999999-9999-4999-8999-999999999903',false);
select * from public.create_bmc_membership_purchase('associate') \gset bmc_recruit_

-- Change today's Admin price after the purchase is created. The completed
-- purchase and commission must continue using the immutable ₦20,000 snapshot.
select set_config('request.jwt.claim.sub','99999999-9999-4999-8999-999999999901',false);
select public.admin_update_bmc_membership_price('associate',30000);

set role service_role;
select public.complete_bmc_membership_purchase(
   :'bmc_recruit_paystack_reference',20000
);
reset role;

do $$
begin
  if not exists(
    select 1 from public.bmc_recruitment_commissions c
    join public.bmc_membership_purchases p on p.id=c.purchase_id
    where c.recruiter_user_id='99999999-9999-4999-8999-999999999902'
      and c.recruited_user_id='99999999-9999-4999-8999-999999999903'
      and c.package_code='associate'
      and c.package_price_snapshot=20000
      and c.commission_rate=5
      and c.commission_amount=1000
      and c.status='locked'
      and p.status='completed'
  ) then
    raise exception 'A qualifying purchase must create a 5%% locked commission using its purchase-time price';
  end if;
end;
$$;

-- The recruiter purchases any paid plan. This unlocks their previously locked
-- direct recruitment commission without mixing it into the sales commission ledger.
select set_config('request.jwt.claim.sub','99999999-9999-4999-8999-999999999902',false);
select * from public.create_bmc_membership_purchase('associate') \gset bmc_recruiter_

set role service_role;
select public.complete_bmc_membership_purchase(
   :'bmc_recruiter_paystack_reference',30000
);
reset role;

do $$
begin
  if not exists(
    select 1 from public.bmc_memberships
    where user_id='99999999-9999-4999-8999-999999999902'
      and package_code='associate'
  ) then
    raise exception 'Successful BMC package payment must activate the paid plan';
  end if;
  if not exists(
    select 1 from public.bmc_recruitment_commissions
    where recruiter_user_id='99999999-9999-4999-8999-999999999902'
      and recruited_user_id='99999999-9999-4999-8999-999999999903'
      and commission_amount=1000 and status='earned' and unlocked_at is not null
  ) then
    raise exception 'Moving a recruiter from Free to a paid plan must unlock eligible recruitment commission';
  end if;
  if (select count(*) from public.bmc_recruitment_commissions
      where recruiter_user_id='99999999-9999-4999-8999-999999999902') <> 1 then
    raise exception 'A single completed recruit purchase must not create duplicate commission rows';
  end if;
  if exists(
    select 1 from public.profiles
    where id in ('99999999-9999-4999-8999-999999999902','99999999-9999-4999-8999-999999999903')
      and current_package is not null
  ) then
    raise exception 'BMC membership must not mutate legacy BH-Realtors profile package fields';
  end if;
end;
$$;

select 'Canonical BMC plans, Free defaults, price snapshots and recruitment unlock verified' as result;
-- A refunded recruit purchase reverses its associated recruitment commission.
select set_config('request.jwt.claim.sub','99999999-9999-4999-8999-999999999901',false);
select public.admin_mark_bmc_membership_refunded(
  :'bmc_recruit_paystack_reference',
  'Refund independently confirmed in regression test'
);
select set_config('test.refunded_recruit_purchase_id', :'bmc_recruit_purchase_id', false);

do $block$
begin
  if not exists (
    select 1 from public.bmc_recruitment_commissions
    where purchase_id=current_setting('test.refunded_recruit_purchase_id')::uuid
      and status='reversed' and reversed_at is not null
  ) then
    raise exception 'Refunded BMC purchase must reverse its recruitment commission';
  end if;
end;
$block$;

-- Refunding the recruiter's latest paid plan restores Free when no prior
-- completed paid plan remains.
select public.admin_mark_bmc_membership_refunded(
  :'bmc_recruiter_paystack_reference',
  'Recruiter plan refund independently confirmed in regression test'
);

do $block$
begin
  if not exists (
    select 1 from public.bmc_memberships
    where user_id='99999999-9999-4999-8999-999999999902'
      and package_code='free'
  ) then
    raise exception 'Refunding the latest paid BMC plan must restore Free';
  end if;
end;
$block$;

-- Only one pending payment intent may exist per BMC identity.
-- The recruiter identity remains registered after the refund, even though its plan returns to Free.
select set_config('request.jwt.claim.sub','99999999-9999-4999-8999-999999999902',false);
select * from public.create_bmc_membership_purchase('associate') \gset bmc_pending_
do $block$
begin
  begin
    perform * from public.create_bmc_membership_purchase('associate');
    raise exception 'A second pending BMC purchase should have been rejected';
  exception when others then
    if sqlerrm not like '%pending BMC plan payment%' then raise; end if;
  end;
end;
$block$;

-- Conflicting direct referral attribution is queued for Admin review and must
-- not prevent the verified recruit's paid membership from activating.
insert into auth.users(id,email,raw_user_meta_data) values
 ('99999999-9999-4999-8999-999999999904','bmc-plan-recruiter-two@example.test','{}'::jsonb),
 ('99999999-9999-4999-8999-999999999905','bmc-plan-recruit-two@example.test','{}'::jsonb);
select public.ensure_bmc_identity_referral_code('99999999-9999-4999-8999-999999999904');
select public.ensure_bmc_identity_referral_code('99999999-9999-4999-8999-999999999905');

insert into public.bmc_division_referral_attributions(
  referral_code_id,division,referrer_user_id,referred_user_id,source_type,source_record_id
)
select c.id,'homes',c.user_id,'99999999-9999-4999-8999-999999999905','signup',
       c.user_id
from public.bmc_division_referral_codes c
where c.user_id in ('99999999-9999-4999-8999-999999999902','99999999-9999-4999-8999-999999999904')
  and c.division='homes';

select set_config('request.jwt.claim.sub','99999999-9999-4999-8999-999999999905',false);
select * from public.create_bmc_membership_purchase('associate') \gset bmc_conflict_
set role service_role;
select public.complete_bmc_membership_purchase(:'bmc_conflict_paystack_reference',30000);
reset role;
select set_config('test.conflict_purchase_id', :'bmc_conflict_purchase_id', false);

do $block$
begin
  if not exists (
    select 1 from public.bmc_memberships
    where user_id='99999999-9999-4999-8999-999999999905'
      and package_code='associate'
  ) then
    raise exception 'Conflicting referral attribution must not block paid membership activation';
  end if;
  if not exists (
    select 1 from public.bmc_recruitment_attribution_reviews
    where purchase_id=current_setting('test.conflict_purchase_id')::uuid
      and status='pending'
  ) then
    raise exception 'Conflicting referral attribution must be queued for Admin review';
  end if;
  if exists (
    select 1 from public.bmc_recruitment_commissions
    where purchase_id=current_setting('test.conflict_purchase_id')::uuid
  ) then
    raise exception 'Ambiguous referral attribution must not award an automatic recruitment commission';
  end if;
end;
$block$;

-- Authorised Admin resolution awards the commission to one recorded candidate,
-- then a separately verified refund reverses it through the guarded Admin RPC.
select set_config('request.jwt.claim.sub','99999999-9999-4999-8999-999999999901',false);
select public.admin_resolve_bmc_recruitment_attribution(
  current_setting('test.conflict_purchase_id')::uuid,
  '99999999-9999-4999-8999-999999999902',
  'Confirmed original signup referral'
);

do $block$
begin
  if not exists (
    select 1 from public.bmc_recruitment_attribution_reviews
    where purchase_id=current_setting('test.conflict_purchase_id')::uuid
      and status='resolved'
  ) then
    raise exception 'Admin attribution resolution must close the review';
  end if;
  if not exists (
    select 1 from public.bmc_recruitment_commissions
    where purchase_id=current_setting('test.conflict_purchase_id')::uuid
      and recruiter_user_id='99999999-9999-4999-8999-999999999902'
      and commission_amount=1500 and status='locked'
  ) then
    raise exception 'Admin resolution must calculate commission from the purchase-time snapshot';
  end if;
end;
$block$;

select public.admin_mark_bmc_membership_refunded(
  :'bmc_conflict_paystack_reference',
  'Paystack refund independently confirmed'
);

do $block$
begin
  if not exists (
    select 1 from public.bmc_recruitment_commissions
    where purchase_id=current_setting('test.conflict_purchase_id')::uuid
      and status='reversed'
      and reversal_reason='Paystack refund independently confirmed'
  ) then
    raise exception 'Verified Admin refund must reverse the recruitment commission with its reason';
  end if;
end;
$block$;

select 'BMC financial lifecycle, refund reversal, pending purchase concurrency and attribution review safeguards verified' as result;
