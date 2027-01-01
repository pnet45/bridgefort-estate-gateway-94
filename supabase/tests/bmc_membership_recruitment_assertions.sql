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
create temporary table bmc_recruit_purchase as
select * from public.create_bmc_membership_purchase('associate');
grant select on bmc_recruit_purchase to service_role;

-- Change today's Admin price after the purchase is created. The completed
-- purchase and commission must continue using the immutable ₦20,000 snapshot.
select set_config('request.jwt.claim.sub','99999999-9999-4999-8999-999999999901',false);
select public.admin_update_bmc_membership_price('associate',30000);

set role service_role;
select public.complete_bmc_membership_purchase(
  (select paystack_reference from bmc_recruit_purchase),20000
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
create temporary table bmc_recruiter_purchase as
select * from public.create_bmc_membership_purchase('associate');
grant select on bmc_recruiter_purchase to service_role;

set role service_role;
select public.complete_bmc_membership_purchase(
  (select paystack_reference from bmc_recruiter_purchase),30000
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
