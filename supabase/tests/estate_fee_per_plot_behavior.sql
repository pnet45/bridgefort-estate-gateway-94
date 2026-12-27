-- Regression tests for per-plot fee billing and default Development Fee coverage.
\set ON_ERROR_STOP on

do $$
declare
  v_estate_count integer;
  v_development_fee_count integer;
begin
  select count(*) into v_estate_count from public.estate;
  select count(*) into v_development_fee_count
  from public.estate e
  where exists (
    select 1 from public.estate_other_payments p
    where p.estate_id = e.id
      and lower(trim(p.payment_name)) = 'development fee'
      and p.is_active = true
      and p.amount = 700000
  );
  if v_estate_count <> v_development_fee_count then
    raise exception 'Every estate must have its default active Development Fee definition';
  end if;
end;
$$;

-- The after-insert trigger must provision a default fee even for an estate with no subscribers.
insert into public.estate(id, name)
values ('00000000-0000-0000-0000-000000000030', 'Future Test Estate');

do $$
begin
  if not exists (
    select 1 from public.estate_other_payments
    where estate_id = '00000000-0000-0000-0000-000000000030'
      and payment_name = 'Development Fee'
      and amount = 700000
      and is_active = true
  ) then
    raise exception 'New estate did not receive its default Development Fee';
  end if;
end;
$$;

set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000099';

do $$
declare
  v_order_plot_count integer;
  v_dev jsonb;
  v_survey jsonb;
  v_deed jsonb;
  v_order uuid := '00000000-0000-0000-0000-000000000011';
  v_estate uuid := '00000000-0000-0000-0000-000000000010';
begin
  select plot_count into v_order_plot_count
  from public.admin_list_estate_fee_orders()
  where order_id = v_order;
  if v_order_plot_count <> 3 then
    raise exception 'Finance order list must expose the verified 3-plot quantity, got %', v_order_plot_count;
  end if;

  select public.admin_create_estate_fee_obligation(
    v_order, id, 700000, null, 'Per-plot development fee test'
  ) into v_dev
  from public.estate_other_payments
  where estate_id = v_estate and payment_name = 'Development Fee' and is_active = true;

  select public.admin_create_estate_fee_obligation(
    v_order, '00000000-0000-0000-0000-000000000014', 125000, null, 'Per-plot survey test'
  ) into v_survey;

  select public.admin_create_estate_fee_obligation(
    v_order, '00000000-0000-0000-0000-000000000015', 250000, null, 'Per-plot deed test'
  ) into v_deed;

  if (v_dev->>'amount_due')::numeric <> 2100000
    or (v_dev->>'plot_count')::integer <> 3
    or (v_dev->>'unit_amount')::numeric <> 700000
    or (v_dev->>'is_per_plot')::boolean is distinct from true then
    raise exception 'Development Fee was not calculated as per-plot rate × purchased plots: %', v_dev;
  end if;

  if (v_survey->>'amount_due')::numeric <> 375000
    or (v_survey->>'plot_count')::integer <> 3
    or (v_survey->>'is_per_plot')::boolean is distinct from true then
    raise exception 'Registered Survey was not calculated per plot: %', v_survey;
  end if;

  if (v_deed->>'amount_due')::numeric <> 750000
    or (v_deed->>'plot_count')::integer <> 3
    or (v_deed->>'is_per_plot')::boolean is distinct from true then
    raise exception 'Deed of Assignment was not calculated per plot: %', v_deed;
  end if;
end;
$$;

reset role;
reset request.jwt.claim.sub;
