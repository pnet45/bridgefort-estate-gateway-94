-- Ensure BMC Homes commission is calculated on each actual paid installment.
-- The older trigger attempted to insert a source type excluded by the live commission constraint
-- while the newer trigger calculated commission on the full contract price.
-- Keep one authoritative per-order-payment trigger and preserve sale records.

alter table public.bmc_division_commissions
  drop constraint if exists bmc_division_commissions_commission_rate_check;

alter table public.bmc_division_commissions
  add constraint bmc_division_commissions_commission_rate_check
  check (commission_rate between 5.00 and 15.00);

drop trigger if exists bmc_award_homes_order_commission on public.orders;
drop function if exists public.award_bmc_homes_order_commission();

create or replace function public.award_bmc_homes_commission_from_paid_order()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  attribution public.bmc_division_referral_attributions;
  item_row jsonb;
  asset_type text;
  v_property_id text;
  v_plot_id text;
  quantity numeric;
  item_gross numeric;
  rate numeric;
  order_gross_total numeric := 0;
  eligible_gross_total numeric := 0;
  weighted_rate_total numeric := 0;
  payment_base numeric := 0;
  eligible_payment numeric := 0;
  effective_rate numeric := 0;
  commission_amount numeric := 0;
begin
  if new.payment_status is distinct from 'paid'
     or old.payment_status is not distinct from 'paid' then
    return new;
  end if;
  if new.bmc_referral_code_id is null or new.user_id is null then
    return new;
  end if;

  select a.* into attribution
  from public.bmc_division_referral_attributions a
  where a.source_type = 'order'
    and a.source_record_id = new.id
    and a.division = 'homes'
  for share;
  if not found then return new; end if;

  if jsonb_typeof(coalesce(new.items,'[]'::jsonb)) <> 'array' then
    return new;
  end if;

  for item_row in
    select value from jsonb_array_elements(coalesce(new.items,'[]'::jsonb))
  loop
    quantity := greatest(1, coalesce(nullif(item_row->>'quantity','')::numeric,1));
    item_gross := coalesce(nullif(item_row->>'price','')::numeric,0) * quantity;
    if item_gross <= 0 then continue; end if;

    -- Allocate the actual paid amount proportionally across all order items.
    -- Documentation and other non-property items stay in the denominator but
    -- are excluded from the commissionable property amount.
    order_gross_total := order_gross_total + item_gross;

    asset_type := lower(trim(coalesce(
      nullif(item_row->>'property_type',''),
      nullif(item_row->>'type',''),
      nullif(item_row->>'category',''),
      ''
    )));
    if asset_type = 'agrovest'
       or asset_type ilike 'documentation%'
       or asset_type ilike '%subscription%'
       or asset_type ilike '%promo%' then
      continue;
    end if;

    if asset_type like '%land%' or asset_type like '%plot%' then
      rate := 15.00;
    elsif asset_type like '%house%'
       or asset_type like '%home%'
       or asset_type like '%apartment%'
       or asset_type like '%flat%'
       or asset_type like '%duplex%'
       or asset_type like '%bungalow%'
       or asset_type like '%terrace%'
       or asset_type like '%residential%' then
      rate := 5.00;
    else
      continue;
    end if;

    v_property_id := nullif(item_row->>'property_id','');
    if v_property_id is null then continue; end if;

    eligible_gross_total := eligible_gross_total + item_gross;
    weighted_rate_total := weighted_rate_total + (item_gross * rate);
    v_plot_id := nullif(item_row->>'plot_id','');

    -- Preserve the full property sale record once; later installment orders
    -- reuse the existing sale row but still create their own commission row.
    if v_plot_id is not null then
      insert into public.bh_property_sales(buyer_id, order_id, property_id, plot_id, property_price)
      values (new.user_id, new.id, v_property_id, v_plot_id, item_gross)
      on conflict (buyer_id, property_id, plot_id) where plot_id is not null do nothing;
    else
      insert into public.bh_property_sales(buyer_id, order_id, property_id, property_price)
      values (new.user_id, new.id, v_property_id, item_gross)
      on conflict (buyer_id, property_id) where plot_id is null do nothing;
    end if;
  end loop;

  if order_gross_total <= 0 or eligible_gross_total <= 0 then
    return new;
  end if;

  payment_base := least(greatest(coalesce(new.total_amount,0),0), order_gross_total);
  eligible_payment := round(payment_base * eligible_gross_total / order_gross_total, 2);
  effective_rate := round(weighted_rate_total / eligible_gross_total, 2);
  commission_amount := round(eligible_payment * effective_rate / 100, 2);

  if eligible_payment <= 0 or commission_amount <= 0 then
    return new;
  end if;

  insert into public.bmc_division_commissions (
    division, referral_attribution_id, referrer_user_id,
    source_type, source_record_id, gross_customer_payment,
    commission_rate, commission_amount, status, payment_reference
  ) values (
    'homes', attribution.id, attribution.referrer_user_id,
    'homes_sale', new.id, eligible_payment,
    effective_rate, commission_amount, 'earned',
    nullif(trim(coalesce(new.payment_reference,'')), '')
  )
  on conflict (source_type, source_record_id) do nothing;

  return new;
end;
$function$;

revoke all on function public.award_bmc_homes_commission_from_paid_order() from public, anon, authenticated;

-- Reattach exactly one trigger after replacing the legacy commission function.
drop trigger if exists bmc_award_homes_order_commission on public.orders;
create trigger bmc_award_homes_order_commission
  after update of payment_status on public.orders
  for each row execute function public.award_bmc_homes_commission_from_paid_order();

comment on function public.award_bmc_homes_commission_from_paid_order() is
  'Awards one BMC Homes commission per paid order/installment, using the actual amount paid and the weighted 15% land / 5% home rate for eligible property items.';
