-- Estate development fee / levy ledger.
-- This migration is additive: existing fee configuration and customer/order data are preserved.
-- No obligations are auto-created; finance admins explicitly assign each fee to an order.

create table if not exists public.estate_fee_obligations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete restrict,
  order_id uuid not null references public.orders(id) on delete restrict,
  estate_id uuid not null references public.estate(id) on delete restrict,
  source_fee_id uuid references public.estate_other_payments(id) on delete set null,
  fee_name text not null check (length(trim(fee_name)) between 2 and 180),
  amount_due numeric(14,2) not null check (amount_due > 0),
  currency text not null default 'NGN' check (currency = 'NGN'),
  due_date date,
  status text not null default 'active' check (status in ('active','waived','cancelled')),
  notes text,
  created_by uuid not null references auth.users(id) on delete restrict,
  updated_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists estate_fee_obligations_user_order_idx
  on public.estate_fee_obligations(user_id, order_id, created_at desc);
create index if not exists estate_fee_obligations_estate_status_idx
  on public.estate_fee_obligations(estate_id, status);
create unique index if not exists estate_fee_obligations_active_source_uidx
  on public.estate_fee_obligations(order_id, source_fee_id)
  where source_fee_id is not null and status = 'active';

create table if not exists public.estate_fee_payments (
  id uuid primary key default gen_random_uuid(),
  obligation_id uuid not null references public.estate_fee_obligations(id) on delete restrict,
  user_id uuid not null references auth.users(id) on delete restrict,
  amount numeric(14,2) not null check (amount > 0),
  payment_method text not null default 'bank_transfer' check (payment_method in ('bank_transfer','pos','cash','cheque','online')),
  transfer_reference text not null check (length(trim(transfer_reference)) >= 3),
  transfer_date date not null check (transfer_date <= current_date + 1),
  receipt_path text,
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  submitted_at timestamptz not null default now(),
  verified_by uuid references auth.users(id) on delete set null,
  verified_at timestamptz,
  admin_note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists estate_fee_payments_transfer_reference_uidx
  on public.estate_fee_payments(lower(trim(transfer_reference)));
create index if not exists estate_fee_payments_obligation_status_idx
  on public.estate_fee_payments(obligation_id, status, created_at desc);
create index if not exists estate_fee_payments_user_created_idx
  on public.estate_fee_payments(user_id, created_at desc);

create table if not exists public.estate_fee_payment_events (
  id uuid primary key default gen_random_uuid(),
  payment_id uuid not null references public.estate_fee_payments(id) on delete restrict,
  obligation_id uuid not null references public.estate_fee_obligations(id) on delete restrict,
  user_id uuid not null references auth.users(id) on delete restrict,
  actor_id uuid references auth.users(id) on delete set null,
  action text not null check (action in ('submitted','approved','rejected')),
  previous_status text,
  new_status text not null,
  amount numeric(14,2) not null,
  note text,
  created_at timestamptz not null default now()
);
create index if not exists estate_fee_payment_events_obligation_idx
  on public.estate_fee_payment_events(obligation_id, created_at desc);

alter table public.estate_fee_obligations enable row level security;
alter table public.estate_fee_payments enable row level security;
alter table public.estate_fee_payment_events enable row level security;

-- Let authorised finance reviewers read the fee definitions needed by the ledger.
drop policy if exists "Estate fee ledger finance can view fee definitions" on public.estate_other_payments;
create policy "Estate fee ledger finance can view fee definitions"
  on public.estate_other_payments for select to authenticated
  using (
    public.user_has_permission((select auth.uid()), 'admin:approve_payments')
    or public.user_has_permission((select auth.uid()), 'payment.approve')
    or public.user_has_permission((select auth.uid()), 'admin:all')
    or public.is_global_admin((select auth.uid()))
  );

drop policy if exists "estate_other_payments_finance_manage" on public.estate_other_payments;
create policy "estate_other_payments_finance_manage"
  on public.estate_other_payments for all to authenticated
  using (
    public.user_has_permission((select auth.uid()), 'payment.approve')
    or public.user_has_permission((select auth.uid()), 'admin:approve_payments')
    or public.user_has_permission((select auth.uid()), 'admin:all')
    or public.is_global_admin((select auth.uid()))
  )
  with check (
    public.user_has_permission((select auth.uid()), 'payment.approve')
    or public.user_has_permission((select auth.uid()), 'admin:approve_payments')
    or public.user_has_permission((select auth.uid()), 'admin:all')
    or public.is_global_admin((select auth.uid()))
  );

-- Fee receipt objects remain private; customers can upload/read only their own
-- user-scoped paths under the existing bank-transfer-receipts bucket.
drop policy if exists "Finance admins read estate fee receipts" on storage.objects;
create policy "Finance admins read estate fee receipts"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'bank-transfer-receipts'
    and (storage.foldername(name))[3] = 'estate-fees'
    and (
      public.user_has_permission(auth.uid(), 'admin:approve_payments')
      or public.user_has_permission(auth.uid(), 'payment.approve')
      or public.user_has_permission(auth.uid(), 'admin:all')
      or public.is_global_admin(auth.uid())
    )
  );

drop policy if exists "Clients read own estate fee obligations" on public.estate_fee_obligations;
create policy "Clients read own estate fee obligations"
  on public.estate_fee_obligations for select to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists "Finance admins read estate fee obligations" on public.estate_fee_obligations;
create policy "Finance admins read estate fee obligations"
  on public.estate_fee_obligations for select to authenticated
  using (
    public.user_has_permission((select auth.uid()), 'admin:view_other_payments')
    or public.user_has_permission((select auth.uid()), 'admin:approve_payments')
    or public.user_has_permission((select auth.uid()), 'payment.approve')
    or public.user_has_permission((select auth.uid()), 'admin:all')
    or public.is_global_admin((select auth.uid()))
  );

drop policy if exists "Clients read own estate fee payments" on public.estate_fee_payments;
create policy "Clients read own estate fee payments"
  on public.estate_fee_payments for select to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists "Finance admins read estate fee payments" on public.estate_fee_payments;
create policy "Finance admins read estate fee payments"
  on public.estate_fee_payments for select to authenticated
  using (
    public.user_has_permission((select auth.uid()), 'admin:view_other_payments')
    or public.user_has_permission((select auth.uid()), 'admin:approve_payments')
    or public.user_has_permission((select auth.uid()), 'payment.approve')
    or public.user_has_permission((select auth.uid()), 'admin:all')
    or public.is_global_admin((select auth.uid()))
  );

drop policy if exists "Clients submit own estate fee payments" on public.estate_fee_payments;
create policy "Clients submit own estate fee payments"
  on public.estate_fee_payments for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and status = 'pending'
    and verified_by is null
    and verified_at is null
    and payment_method = 'bank_transfer'
    and receipt_path is not null
    and admin_note is null
  );

drop policy if exists "Clients and finance admins read estate fee payment events" on public.estate_fee_payment_events;
create policy "Clients and finance admins read estate fee payment events"
  on public.estate_fee_payment_events for select to authenticated
  using (
    user_id = (select auth.uid())
    or public.user_has_permission((select auth.uid()), 'admin:view_other_payments')
    or public.user_has_permission((select auth.uid()), 'admin:approve_payments')
    or public.user_has_permission((select auth.uid()), 'payment.approve')
    or public.user_has_permission((select auth.uid()), 'admin:all')
    or public.is_global_admin((select auth.uid()))
  );

revoke all on table public.estate_fee_obligations, public.estate_fee_payments, public.estate_fee_payment_events from public, anon, authenticated;
grant select on table public.estate_fee_obligations, public.estate_fee_payments, public.estate_fee_payment_events to authenticated;
grant insert on table public.estate_fee_payments to authenticated;

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

create or replace function private.validate_estate_fee_payment()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_obligation public.estate_fee_obligations%rowtype;
  v_reserved numeric(14,2);
  v_caller uuid := auth.uid();
  v_is_finance_admin boolean;
begin
  v_is_finance_admin := v_caller is not null and (
    public.user_has_permission(v_caller, 'admin:approve_payments')
    or public.user_has_permission(v_caller, 'payment.approve')
    or public.user_has_permission(v_caller, 'admin:all')
    or public.is_global_admin(v_caller)
  );

  if tg_op = 'INSERT' then
    select * into v_obligation
    from public.estate_fee_obligations
    where id = new.obligation_id
    for update;

    if not found or v_obligation.user_id <> new.user_id or v_obligation.status <> 'active' then
      raise exception using errcode = '42501', message = 'Active fee obligation not found for this customer';
    end if;

    if length(trim(new.transfer_reference)) < 3 then
      raise exception using errcode = '22023', message = 'A valid payment reference is required';
    end if;

    if new.status = 'pending' then
      if v_caller is null or new.user_id <> v_caller then
        raise exception using errcode = '42501', message = 'You may only submit a fee payment for your own account';
      end if;
      if new.payment_method <> 'bank_transfer' or new.verified_by is not null or new.verified_at is not null or new.admin_note is not null or new.receipt_path is null then
        raise exception using errcode = '42501', message = 'Customer submissions must be bank transfers with receipt evidence and start as pending';
      end if;
    elsif new.status = 'approved' then
      if not v_is_finance_admin or new.verified_by is distinct from v_caller or new.verified_at is null then
        raise exception using errcode = '42501', message = 'Only authorised finance administrators can record verified payments';
      end if;
    else
      raise exception using errcode = '42501', message = 'New fee payments must be pending customer evidence or approved finance records';
    end if;

    if new.receipt_path is not null then
      if new.receipt_path not like
        new.user_id::text || '/' || v_obligation.order_id::text || '/estate-fees/' ||
        v_obligation.id::text || '/%' then
        raise exception using errcode = '22023', message = 'Receipt path does not match this fee obligation';
      end if;
      if not exists (
        select 1 from storage.objects
        where bucket_id = 'bank-transfer-receipts' and name = new.receipt_path
      ) then
        raise exception using errcode = '22023', message = 'The uploaded receipt could not be found in private storage';
      end if;
    elsif new.status = 'pending' then
      raise exception using errcode = '22023', message = 'Customer bank transfer receipt is required';
    end if;

    select coalesce(sum(amount), 0) into v_reserved
    from public.estate_fee_payments
    where obligation_id = new.obligation_id
      and status in ('pending','approved');

    if new.amount > greatest(0, v_obligation.amount_due - v_reserved) + 0.01 then
      raise exception using errcode = '22023', message = 'Payment exceeds the remaining fee balance';
    end if;

    new.transfer_reference := trim(new.transfer_reference);
    return new;
  end if;

  if tg_op = 'UPDATE' then
    if new.obligation_id is distinct from old.obligation_id
      or new.user_id is distinct from old.user_id
      or new.amount is distinct from old.amount
      or new.payment_method is distinct from old.payment_method
      or new.transfer_reference is distinct from old.transfer_reference
      or new.transfer_date is distinct from old.transfer_date
      or new.receipt_path is distinct from old.receipt_path
      or new.submitted_at is distinct from old.submitted_at then
      raise exception using errcode = '42501', message = 'Submitted fee payment evidence is immutable';
    end if;
    if old.status <> 'pending' or new.status not in ('approved','rejected') then
      raise exception using errcode = '55000', message = 'Only pending fee payments can be verified';
    end if;
    if not v_is_finance_admin then
      raise exception using errcode = '42501', message = 'Not authorised to verify fee payments';
    end if;
    if new.verified_by is distinct from v_caller or new.verified_at is null then
      raise exception using errcode = '42501', message = 'Verification actor and timestamp are required';
    end if;
    return new;
  end if;

  return new;
end;
$$;

revoke all on function private.validate_estate_fee_payment() from public, anon, authenticated;

create or replace function private.record_estate_fee_payment_event()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.estate_fee_payment_events(
    payment_id, obligation_id, user_id, actor_id, action,
    previous_status, new_status, amount, note
  ) values (
    new.id, new.obligation_id, new.user_id, auth.uid(),
    case when tg_op = 'INSERT' and new.status = 'pending' then 'submitted' else new.status end,
    case when tg_op = 'INSERT' then null else old.status end,
    new.status, new.amount, new.admin_note
  );
  return new;
end;
$$;
revoke all on function private.record_estate_fee_payment_event() from public, anon, authenticated;

drop trigger if exists estate_fee_payment_validate on public.estate_fee_payments;
create trigger estate_fee_payment_validate
  before insert or update on public.estate_fee_payments
  for each row execute function private.validate_estate_fee_payment();

drop trigger if exists estate_fee_payment_audit on public.estate_fee_payments;
create trigger estate_fee_payment_audit
  after insert or update on public.estate_fee_payments
  for each row execute function private.record_estate_fee_payment_event();

create or replace function public.admin_list_estate_fee_orders()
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

create or replace function public.admin_create_estate_fee_obligation(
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

create or replace function public.admin_record_estate_fee_payment(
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

create or replace function public.admin_decide_estate_fee_payment(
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

revoke all on function public.admin_list_estate_fee_orders() from public, anon;
revoke all on function public.admin_create_estate_fee_obligation(uuid,uuid,numeric,date,text) from public, anon;
revoke all on function public.admin_decide_estate_fee_payment(uuid,text,text) from public, anon;
revoke all on function public.admin_record_estate_fee_payment(uuid,numeric,text,text,date,text) from public, anon;
grant execute on function public.admin_list_estate_fee_orders() to authenticated;
grant execute on function public.admin_create_estate_fee_obligation(uuid,uuid,numeric,date,text) to authenticated;
grant execute on function public.admin_decide_estate_fee_payment(uuid,text,text) to authenticated;
grant execute on function public.admin_record_estate_fee_payment(uuid,numeric,text,text,date,text) to authenticated;

comment on table public.estate_fee_obligations is
  'Order-scoped snapshots of estate development fees and levies assigned by authorised finance administrators. No historical obligations are auto-created.';
comment on table public.estate_fee_payments is
  'Customer-submitted bank transfer evidence and finance-recorded payments for an estate fee obligation. Only approved payments count as paid.';
comment on table public.estate_fee_payment_events is
  'Append-only audit history for estate fee payment submissions and administrator decisions.';
