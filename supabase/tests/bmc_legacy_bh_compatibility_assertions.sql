-- Legacy BH-Realtors compatibility assertions. Runs only in the disposable BMC PostgreSQL database.
\set ON_ERROR_STOP on

-- BMC signup, attribution, KYC and network changes must not rewrite legacy BH-Realtors
-- identity, sponsor links, property-sale history, commission balances or paid records.
do $legacy$
begin
  if not exists (
    select 1 from public.profiles
    where id='99999999-9999-4999-8999-999999999991'
      and is_pbo is true and pbo_referral_code='BH-LEGACY-SPONSOR'
      and wallet_balance=2500 and total_commissions=7500
      and current_package='gold' and current_rank='gold' and is_active is true
  ) then
    raise exception 'BMC migrations changed the legacy BH-Realtors sponsor identity or balances';
  end if;

  if not exists (
    select 1 from public.profiles
    where id='99999999-9999-4999-8999-999999999992'
      and is_pbo is true and pbo_referral_code='BH-LEGACY-BUYER'
      and referred_by_id='99999999-9999-4999-8999-999999999991'
      and wallet_balance=500 and total_commissions=1200
      and current_package='associate' and current_rank='associate' and is_active is true
  ) then
    raise exception 'BMC migrations changed the legacy BH-Realtors buyer identity or sponsor relationship';
  end if;

  if not exists (
    select 1 from public.bh_property_sales
    where id='99999999-9999-4999-8999-999999999994'
      and buyer_id='99999999-9999-4999-8999-999999999992'
      and order_id='99999999-9999-4999-8999-999999999993'
      and property_id='LEGACY-ESTATE' and plot_id='LEGACY-PLOT-01'
      and property_price=250000
  ) then
    raise exception 'BMC migrations changed or removed a legacy BH-Realtors property sale';
  end if;

  if not exists (
    select 1 from public.mlm_commissions
    where id='99999999-9999-4999-8999-999999999995'
      and source_order_id='99999999-9999-4999-8999-999999999993'
      and source_property_sale_id='99999999-9999-4999-8999-999999999994'
      and beneficiary_id='99999999-9999-4999-8999-999999999991'
      and commission_rate=10 and commission_amount=25000
      and status='paid' and description='Legacy BH commission fixture'
  ) then
    raise exception 'BMC migrations changed or removed a paid legacy BH-Realtors commission';
  end if;
end;
$legacy$;

select 'Legacy BH-Realtors identity, property sale and paid commission preserved' as result;
