-- Isolated test for the separately reviewed BH-Realtors commission schedule candidate.
-- Runs only after the candidate migration has been applied to disposable PostgreSQL.
\set ON_ERROR_STOP on

drop trigger if exists test_legacy_bhrealtor_schedule_regression on public.orders;
create trigger test_legacy_bhrealtor_schedule_regression
after update of payment_status on public.orders
for each row execute function public.award_bhrealtor_property_sale_commission();

do $legacy$
declare
  land_order_id uuid;
  house_order_id uuid;
  land_sale_id uuid;
  house_sale_id uuid;
begin
  -- A new land sale by a legacy BH-referred customer earns 15% direct commission.
  insert into public.orders
    (user_id,customer_email,customer_name,total_amount,payment_reference,payment_status,items)
  values
    ('99999999-9999-4999-8999-999999999996',
     'legacy-bh-land-buyer@example.test','Legacy BH Land Buyer',
     100000,'LEGACY-BH-LAND-TEST','pending',
     jsonb_build_array(jsonb_build_object(
       'property_type','Land','property_id','LEGACY-LAND-TEST',
       'plot_id','LEGACY-LAND-PLOT','quantity',1,'price',100000
     )))
  returning id into land_order_id;

  update public.orders set payment_status='paid' where id=land_order_id;

  select id into land_sale_id
  from public.bh_property_sales
  where order_id=land_order_id and property_id='LEGACY-LAND-TEST'
    and plot_id='LEGACY-LAND-PLOT';

  if land_sale_id is null or not exists (
    select 1 from public.mlm_commissions
    where source_order_id=land_order_id
      and source_property_sale_id=land_sale_id
      and beneficiary_id='99999999-9999-4999-8999-999999999991'
      and sponsor_level=1 and commission_rate=15
      and commission_amount=15000 and status='available'
  ) then
    raise exception 'New legacy BH land sale did not award the expected 15 percent direct commission';
  end if;

  -- A new house sale earns 5% direct commission and no second-level property commission.
  insert into public.orders
    (user_id,customer_email,customer_name,total_amount,payment_reference,payment_status,items)
  values
    ('99999999-9999-4999-8999-999999999997',
     'legacy-bh-house-buyer@example.test','Legacy BH House Buyer',
     200000,'LEGACY-BH-HOUSE-TEST','pending',
     jsonb_build_array(jsonb_build_object(
       'property_type','House','property_id','LEGACY-HOUSE-TEST',
       'quantity',1,'price',200000
     )))
  returning id into house_order_id;

  update public.orders set payment_status='paid' where id=house_order_id;

  select id into house_sale_id
  from public.bh_property_sales
  where order_id=house_order_id and property_id='LEGACY-HOUSE-TEST'
    and plot_id is null;

  if house_sale_id is null or not exists (
    select 1 from public.mlm_commissions
    where source_order_id=house_order_id
      and source_property_sale_id=house_sale_id
      and beneficiary_id='99999999-9999-4999-8999-999999999991'
      and sponsor_level=1 and commission_rate=5
      and commission_amount=10000 and status='available'
  ) then
    raise exception 'New legacy BH house sale did not award the expected 5 percent direct commission';
  end if;

  if exists (
    select 1 from public.mlm_commissions
    where source_property_sale_id=house_sale_id and sponsor_level > 1
  ) then
    raise exception 'Legacy BH house sale unexpectedly created a second-level commission';
  end if;

  -- The pre-existing sale and paid commission remain exactly as originally seeded.
  if not exists (
    select 1 from public.bh_property_sales
    where id='99999999-9999-4999-8999-999999999994'
      and order_id='99999999-9999-4999-8999-999999999993'
      and property_price=250000
  ) or not exists (
    select 1 from public.mlm_commissions
    where id='99999999-9999-4999-8999-999999999995'
      and source_order_id='99999999-9999-4999-8999-999999999993'
      and source_property_sale_id='99999999-9999-4999-8999-999999999994'
      and commission_rate=10 and commission_amount=25000
      and status='paid'
  ) then
    raise exception 'The candidate commission schedule changed pre-existing legacy BH sale or paid commission history';
  end if;

  if not exists (
    select 1 from public.profiles
    where id='99999999-9999-4999-8999-999999999992'
      and referred_by_id='99999999-9999-4999-8999-999999999991'
      and pbo_referral_code='BH-LEGACY-BUYER'
  ) then
    raise exception 'The candidate commission schedule changed the legacy BH buyer referral identity';
  end if;

  if not exists (
    select 1 from public.profiles
    where id='99999999-9999-4999-8999-999999999991'
      and wallet_balance=27500
      and total_commissions=32500
      and total_personal_volume=300000
  ) then
    raise exception 'Legacy BH wallet, commission or sales volume totals do not reflect only the two new test sales';
  end if;
end;
$legacy$;

select 'Legacy BH commission schedule candidate passed isolated land/house and historical-preservation assertions' as result;
