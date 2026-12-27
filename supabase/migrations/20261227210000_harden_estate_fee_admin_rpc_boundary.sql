-- Keep privileged estate fee ledger routines outside the API-exposed public schema.
-- Public RPC entry points become SECURITY INVOKER wrappers; the private routines
-- continue to verify auth.uid() and the canonical finance permissions.
create or replace function private.admin_list_estate_fee_orders()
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
  property_summary text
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
    q.payment_status, q.property_summary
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
        from jsonb_array_elements(coalesce(o.items, '[]'::jsonb)) item
      ), 'Estate property') as property_summary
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
    raise exception using errcode = '22023', message = 'Select an order, fee and valid amount';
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

  select * into v_fee
  from public.estate_other_payments
  where id = _fee_id and estate_id = v_subscription.estate_id and coalesce(is_active,true) = true;
  if not found then
    raise exception using errcode = '22023', message = 'The selected fee is inactive or belongs to another estate';
  end if;

  insert into public.estate_fee_obligations(
    user_id, order_id, estate_id, source_fee_id, fee_name, amount_due,
    due_date, notes, created_by
  ) values (
    v_order.user_id, v_order.id, v_subscription.estate_id, v_fee.id,
    v_fee.payment_name, round(_amount,2), _due_date,
    nullif(trim(coalesce(_notes,'')),''), caller
  ) returning * into v_obligation;

  return jsonb_build_object(
    'id', v_obligation.id, 'order_id', v_obligation.order_id,
    'fee_name', v_obligation.fee_name, 'amount_due', v_obligation.amount_due,
    'status', v_obligation.status
  );
exception
  when unique_violation then
    raise exception using errcode = '23505', message = 'This active fee is already assigned to the selected order';
end;
$$;

create or replace function private.admin_record_estate_fee_payment(
  _obligation_id uuid,
  _amount numeric,
  _method text,
  _reference text,
  _payment_date date,
  _notes text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller uuid := auth.uid();
  v_obligation public.estate_fee_obligations%rowtype;
  v_payment public.estate_fee_payments%rowtype;
begin
  if caller is null or not (
    public.user_has_permission(caller, 'admin:approve_payments')
    or public.user_has_permission(caller, 'payment.approve')
    or public.user_has_permission(caller, 'admin:all')
    or public.is_global_admin(caller)
  ) then
    raise exception using errcode = '42501', message = 'Not authorised to record estate fee payments';
  end if;
  if _amount is null or _amount <= 0
    or lower(coalesce(_method,'')) not in ('bank_transfer','pos','cash','cheque','online')
    or length(trim(coalesce(_reference,''))) < 3
    or _payment_date is null or _payment_date > current_date + 1 then
    raise exception using errcode = '22023', message = 'Enter a valid amount, payment method, reference and date';
  end if;

  select * into v_obligation
  from public.estate_fee_obligations
  where id = _obligation_id
  for update;
  if not found or v_obligation.status <> 'active' then
    raise exception using errcode = 'P0002', message = 'Active estate fee obligation was not found';
  end if;

  insert into public.estate_fee_payments(
    obligation_id, user_id, amount, payment_method, transfer_reference,
    transfer_date, status, verified_by, verified_at, admin_note
  ) values (
    v_obligation.id, v_obligation.user_id, round(_amount,2), lower(_method),
    trim(_reference), _payment_date, 'approved', caller, now(),
    nullif(trim(coalesce(_notes,'')), '')
  ) returning * into v_payment;

  return jsonb_build_object(
    'success', true, 'payment_id', v_payment.id,
    'amount', v_payment.amount, 'status', v_payment.status,
    'payment_method', v_payment.payment_method
  );
end;
$$;

create or replace function private.admin_decide_estate_fee_payment(
  _payment_id uuid,
  _decision text,
  _notes text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller uuid := auth.uid();
  v_payment public.estate_fee_payments%rowtype;
begin
  if caller is null or not (
    public.user_has_permission(caller, 'admin:approve_payments')
    or public.user_has_permission(caller, 'payment.approve')
    or public.user_has_permission(caller, 'admin:all')
    or public.is_global_admin(caller)
  ) then
    raise exception using errcode = '42501', message = 'Not authorised to verify estate fee payments';
  end if;
  if lower(coalesce(_decision,'')) not in ('approved','rejected') then
    raise exception using errcode = '22023', message = 'Decision must be approved or rejected';
  end if;

  select * into v_payment
  from public.estate_fee_payments
  where id = _payment_id
  for update;
  if not found then
    raise exception using errcode = 'P0002', message = 'Estate fee payment was not found';
  end if;
  if v_payment.status <> 'pending' then
    raise exception using errcode = '55000', message = 'This fee payment has already been processed';
  end if;

  update public.estate_fee_payments
  set status = lower(_decision),
      verified_by = caller,
      verified_at = now(),
      admin_note = nullif(trim(coalesce(_notes,'')), ''),
      updated_at = now()
  where id = v_payment.id;

  return jsonb_build_object('success', true, 'payment_id', v_payment.id, 'decision', lower(_decision));
end;
$$;


-- The API-exposed entry points are invoker wrappers only. Privileged logic lives
-- in the non-exposed private schema and remains permission-checked by auth.uid().
grant usage on schema private to authenticated;

create or replace function public.admin_list_estate_fee_orders()
returns table (
  order_id uuid, user_id uuid, customer_name text, customer_email text,
  estate_id uuid, estate_name text, order_created_at timestamptz,
  total_amount numeric, amount_paid numeric, payment_status text, property_summary text
)
language sql
security invoker
set search_path = ''
as $$ select * from private.admin_list_estate_fee_orders(); $$;

create or replace function public.admin_create_estate_fee_obligation(
  _order_id uuid, _fee_id uuid, _amount numeric,
  _due_date date default null, _notes text default null
)
returns jsonb
language sql
security invoker
set search_path = ''
as $$ select private.admin_create_estate_fee_obligation($1,$2,$3,$4,$5); $$;

create or replace function public.admin_record_estate_fee_payment(
  _obligation_id uuid, _amount numeric, _method text,
  _reference text, _payment_date date, _notes text default null
)
returns jsonb
language sql
security invoker
set search_path = ''
as $$ select private.admin_record_estate_fee_payment($1,$2,$3,$4,$5,$6); $$;

create or replace function public.admin_decide_estate_fee_payment(
  _payment_id uuid, _decision text, _notes text default null
)
returns jsonb
language sql
security invoker
set search_path = ''
as $$ select private.admin_decide_estate_fee_payment($1,$2,$3); $$;

revoke all on function private.admin_list_estate_fee_orders() from public, anon;
revoke all on function private.admin_create_estate_fee_obligation(uuid,uuid,numeric,date,text) from public, anon;
revoke all on function private.admin_record_estate_fee_payment(uuid,numeric,text,text,date,text) from public, anon;
revoke all on function private.admin_decide_estate_fee_payment(uuid,text,text) from public, anon;
grant execute on function private.admin_list_estate_fee_orders() to authenticated;
grant execute on function private.admin_create_estate_fee_obligation(uuid,uuid,numeric,date,text) to authenticated;
grant execute on function private.admin_record_estate_fee_payment(uuid,numeric,text,text,date,text) to authenticated;
grant execute on function private.admin_decide_estate_fee_payment(uuid,text,text) to authenticated;

revoke all on function public.admin_list_estate_fee_orders() from public, anon;
revoke all on function public.admin_create_estate_fee_obligation(uuid,uuid,numeric,date,text) from public, anon;
revoke all on function public.admin_record_estate_fee_payment(uuid,numeric,text,text,date,text) from public, anon;
revoke all on function public.admin_decide_estate_fee_payment(uuid,text,text) from public, anon;
grant execute on function public.admin_list_estate_fee_orders() to authenticated;
grant execute on function public.admin_create_estate_fee_obligation(uuid,uuid,numeric,date,text) to authenticated;
grant execute on function public.admin_record_estate_fee_payment(uuid,numeric,text,text,date,text) to authenticated;
grant execute on function public.admin_decide_estate_fee_payment(uuid,text,text) to authenticated;

comment on schema private is 'Non-API schema for privileged Bridgefort database routines and trigger helpers.';
