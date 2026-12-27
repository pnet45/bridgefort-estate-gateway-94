-- Per-plot estate fee billing and default Development Fee definitions.
-- Finance-entered rates remain editable; this seeds only missing definitions.
alter table public.estate_fee_obligations
  add column if not exists unit_amount numeric(14,2),
  add column if not exists plot_count integer,
  add column if not exists is_per_plot boolean;

alter table public.estate_fee_obligations
  drop constraint if exists estate_fee_obligations_per_plot_snapshot_check;
alter table public.estate_fee_obligations
  add constraint estate_fee_obligations_per_plot_snapshot_check
  check (
    is_per_plot is null
    or (
      unit_amount is not null and unit_amount > 0
      and (
        (is_per_plot = true and plot_count is not null and plot_count > 0
          and amount_due = round(unit_amount * plot_count, 2))
        or
        (is_per_plot = false and amount_due = unit_amount)
      )
    )
  );

create unique index if not exists estate_other_payments_one_development_fee_per_estate
  on public.estate_other_payments (estate_id)
  where lower(trim(payment_name)) = 'development fee';

insert into public.estate_other_payments (estate_id, payment_name, amount, description, is_active)
select e.id, 'Development Fee', 700000,
       'Development Fee is charged per plot. The total customer obligation is the finance-configured rate multiplied by the number of plots purchased.',
       true
from public.estate e
where not exists (
  select 1 from public.estate_other_payments p
  where p.estate_id = e.id and lower(trim(p.payment_name)) = 'development fee'
);

create or replace function private.ensure_estate_development_fee()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.estate_other_payments (estate_id, payment_name, amount, description, is_active)
  values (
    new.id,
    'Development Fee',
    700000,
    'Development Fee is charged per plot. The total customer obligation is the finance-configured rate multiplied by the number of plots purchased.',
    true
  )
  on conflict (estate_id) where lower(trim(payment_name)) = 'development fee'
  do nothing;
  return new;
end;
$$;

revoke all on function private.ensure_estate_development_fee() from public, anon, authenticated;
drop trigger if exists estate_create_default_development_fee on public.estate;
create trigger estate_create_default_development_fee
  after insert on public.estate
  for each row execute function private.ensure_estate_development_fee();

-- Recreate the private order-list routine and public invoker wrapper because
-- the result now includes the verified quantity of plots in the selected order.
drop function if exists public.admin_list_estate_fee_orders();
drop function if exists private.admin_list_estate_fee_orders();

create function private.admin_list_estate_fee_orders()
returns table (
  order_id uuid,
  user_id uuid,
  customer_name text,
  customer_email text,
  estate_id uuid,
  estate_name text,
  order_created_at timestamptz,
  total_amount numeric,
  amount_paid numeric,
  payment_status text,
  property_summary text,
  plot_count integer
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller uuid := auth.uid();
begin
  if caller is null or not (
    public.user_has_permission(caller, 'admin:view_other_payments')
    or public.user_has_permission(caller, 'admin:approve_payments')
    or public.user_has_permission(caller, 'payment.approve')
    or public.user_has_permission(caller, 'admin:all')
    or public.is_global_admin(caller)
  ) then
    raise exception using errcode = '42501', message = 'Not authorised to view estate fee orders';
  end if;

  return query
  select q.order_id, q.user_id, q.customer_name, q.customer_email, q.estate_id,
    q.estate_name, q.order_created_at, q.total_amount, q.amount_paid,
    q.payment_status, q.property_summary, q.plot_count
  from (
    select distinct on (o.id)
      o.id as order_id,
      o.user_id,
      o.customer_name,
      o.customer_email,
      es.estate_id,
      coalesce(nullif(es.estate_name, ''), e.name) as estate_name,
      o.created_at as order_created_at,
      o.total_amount,
      o.amount_paid,
      o.payment_status,
      coalesce((
        select string_agg(
          concat_ws(' · ', nullif(item->>'property_name',''),
            case when nullif(item->>'quantity','') is not null then 'x' || (item->>'quantity') end,
            nullif(item->>'plot_id','')),
          ', '
        )
        from jsonb_array_elements(
          case when jsonb_typeof(o.items) = 'array' then o.items else '[]'::jsonb end
        ) item
        where item->>'property_id' = es.estate_id::text
          or (
            nullif(item->>'property_id','') is null
            and lower(coalesce(item->>'property_name','')) =
                lower(coalesce(nullif(es.estate_name,''), e.name, ''))
          )
      ), 'Estate property') as property_summary,
      (
        select coalesce(sum(
          case when coalesce(item->>'quantity','') ~ '^[0-9]+$'
            then (item->>'quantity')::integer else 0 end
        ), 0)::integer
        from jsonb_array_elements(
          case when jsonb_typeof(o.items) = 'array' then o.items else '[]'::jsonb end
        ) item
        where item->>'property_id' = es.estate_id::text
          or (
            nullif(item->>'property_id','') is null
            and lower(coalesce(item->>'property_name','')) =
                lower(coalesce(nullif(es.estate_name,''), e.name, ''))
          )
      ) as plot_count
    from public.estate_subscriptions es
    join public.orders o on o.id = es.order_id and o.user_id = es.user_id
    left join public.estate e on e.id = es.estate_id
    where es.order_id is not null
      and es.estate_id is not null
      and (coalesce(o.amount_paid, 0) > 0 or lower(coalesce(o.payment_status,'')) in ('paid','completed'))
      and lower(coalesce(o.payment_status,'')) not in ('cancelled','rejected')
    order by o.id, es.created_at desc
  ) q
  order by q.order_created_at desc
  limit 300;
end;
$$;

-- The _amount argument is the finance-configured rate per plot for Development
-- Fee, Registered Survey and Deed of Assignment. The database calculates and
-- stores the full order obligation; other fee types remain order-level amounts.
create or replace function private.admin_create_estate_fee_obligation(
  _order_id uuid,
  _fee_id uuid,
  _amount numeric,
  _due_date date default null,
  _notes text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller uuid := auth.uid();
  v_order public.orders%rowtype;
  v_subscription public.estate_subscriptions%rowtype;
  v_fee public.estate_other_payments%rowtype;
  v_obligation public.estate_fee_obligations%rowtype;
  v_estate_name text;
  v_plot_count integer;
  v_is_per_plot boolean;
  v_amount_due numeric(14,2);
begin
  if caller is null or not (
    public.user_has_permission(caller, 'admin:approve_payments')
    or public.user_has_permission(caller, 'payment.approve')
    or public.user_has_permission(caller, 'admin:all')
    or public.is_global_admin(caller)
  ) then
    raise exception using errcode = '42501', message = 'Not authorised to assign estate fees';
  end if;
  if _order_id is null or _fee_id is null or _amount is null or _amount <= 0 then
    raise exception using errcode = '22023', message = 'Select an order, fee and valid per-plot rate or amount';
  end if;

  select * into v_order from public.orders where id = _order_id for update;
  if not found or lower(coalesce(v_order.payment_status,'')) in ('cancelled','rejected')
    or (coalesce(v_order.amount_paid,0) <= 0 and lower(coalesce(v_order.payment_status,'')) not in ('paid','completed')) then
    raise exception using errcode = '55000', message = 'An active customer property order is required';
  end if;

  select * into v_subscription
  from public.estate_subscriptions
  where order_id = v_order.id and user_id = v_order.user_id and estate_id is not null
  order by created_at desc
  limit 1;
  if not found then
    raise exception using errcode = 'P0002', message = 'Estate subscription was not found for this order';
  end if;

  select coalesce(nullif(v_subscription.estate_name,''), e.name)
  into v_estate_name
  from public.estate e
  where e.id = v_subscription.estate_id;

  select * into v_fee
  from public.estate_other_payments
  where id = _fee_id and estate_id = v_subscription.estate_id and coalesce(is_active,true) = true;
  if not found then
    raise exception using errcode = '22023', message = 'The selected fee is inactive or belongs to another estate';
  end if;

  v_is_per_plot := (
    lower(trim(v_fee.payment_name)) = 'development fee'
    or lower(trim(v_fee.payment_name)) like '%registered survey%'
    or lower(trim(v_fee.payment_name)) like '%deed of assignment%'
  );

  select coalesce(sum(
    case when coalesce(item->>'quantity','') ~ '^[0-9]+$'
      then (item->>'quantity')::integer else 0 end
  ), 0)::integer
  into v_plot_count
  from jsonb_array_elements(
    case when jsonb_typeof(v_order.items) = 'array' then v_order.items else '[]'::jsonb end
  ) item
  where item->>'property_id' = v_subscription.estate_id::text
    or (
      nullif(item->>'property_id','') is null
      and lower(coalesce(item->>'property_name','')) = lower(coalesce(v_estate_name,''))
    );

  if v_is_per_plot and coalesce(v_plot_count,0) < 1 then
    raise exception using errcode = '22023',
      message = 'A verified plot quantity could not be found for this order. Confirm the order plot quantity before assigning this per-plot fee.';
  end if;

  v_amount_due := case when v_is_per_plot
    then round(_amount * v_plot_count, 2)
    else round(_amount, 2)
  end;

  insert into public.estate_fee_obligations(
    user_id, order_id, estate_id, source_fee_id, fee_name, amount_due,
    unit_amount, plot_count, is_per_plot,
    due_date, notes, created_by
  ) values (
    v_order.user_id, v_order.id, v_subscription.estate_id, v_fee.id,
    v_fee.payment_name, v_amount_due,
    round(_amount,2), v_plot_count, v_is_per_plot,
    _due_date, nullif(trim(coalesce(_notes,'')),''), caller
  ) returning * into v_obligation;

  return jsonb_build_object(
    'id', v_obligation.id, 'order_id', v_obligation.order_id,
    'fee_name', v_obligation.fee_name, 'unit_amount', v_obligation.unit_amount,
    'plot_count', v_obligation.plot_count, 'is_per_plot', v_obligation.is_per_plot,
    'amount_due', v_obligation.amount_due, 'status', v_obligation.status
  );
exception
  when unique_violation then
    raise exception using errcode = '23505', message = 'This active fee is already assigned to the selected order';
end;
$$;

-- Public RPC remains an invoker wrapper around the private permission-checked routine.
create or replace function public.admin_list_estate_fee_orders()
returns table (
  order_id uuid, user_id uuid, customer_name text, customer_email text,
  estate_id uuid, estate_name text, order_created_at timestamptz,
  total_amount numeric, amount_paid numeric, payment_status text,
  property_summary text, plot_count integer
)
language sql
security invoker
set search_path = ''
as $$ select * from private.admin_list_estate_fee_orders(); $$;

revoke all on function private.admin_list_estate_fee_orders() from public, anon;
revoke all on function private.admin_create_estate_fee_obligation(uuid,uuid,numeric,date,text) from public, anon;
grant execute on function private.admin_list_estate_fee_orders() to authenticated;
grant execute on function private.admin_create_estate_fee_obligation(uuid,uuid,numeric,date,text) to authenticated;

revoke all on function public.admin_list_estate_fee_orders() from public, anon;
revoke all on function public.admin_create_estate_fee_obligation(uuid,uuid,numeric,date,text) from public, anon;
grant execute on function public.admin_list_estate_fee_orders() to authenticated;
grant execute on function public.admin_create_estate_fee_obligation(uuid,uuid,numeric,date,text) to authenticated;

comment on column public.estate_fee_obligations.unit_amount is
  'Finance-configured per-plot rate for per-plot fees, or the full order-level amount for other fees.';
comment on column public.estate_fee_obligations.plot_count is
  'Plot quantity snapshotted from the matching estate items in the source customer order.';
comment on column public.estate_fee_obligations.is_per_plot is
  'Whether amount_due was calculated as unit_amount multiplied by plot_count.';
