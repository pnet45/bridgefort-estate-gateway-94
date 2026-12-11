-- Record the gross-to-net BMC payout calculation and disclosure audit.
-- No WHT rate or administrative-fee amount is assumed by this migration.
-- Finance-approved amounts must be supplied by an authorised BMC manager per payout.

create table if not exists public.bmc_commission_payouts (
  id uuid primary key default gen_random_uuid(),
  commission_id uuid not null unique
    references public.bmc_division_commissions(id) on delete restrict,
  gross_commission_amount numeric(14,2) not null check (gross_commission_amount >= 0),
  withholding_tax_amount numeric(14,2) not null check (withholding_tax_amount >= 0),
  administrative_fee_amount numeric(14,2) not null check (administrative_fee_amount >= 0),
  net_payable_amount numeric(14,2)
    generated always as (gross_commission_amount - withholding_tax_amount - administrative_fee_amount) stored,
  deduction_note text,
  admin_fee_approval_reference text,
  disclosure_confirmed boolean not null check (disclosure_confirmed is true),
  disclosed_at timestamptz not null,
  disclosed_by uuid not null references auth.users(id) on delete restrict,
  payout_reference text not null check (length(trim(payout_reference)) >= 3),
  paid_at timestamptz not null,
  paid_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  constraint bmc_commission_payout_deductions_within_gross
    check (withholding_tax_amount + administrative_fee_amount <= gross_commission_amount),
  constraint bmc_commission_payout_deduction_explanation
    check (
      (withholding_tax_amount = 0 and administrative_fee_amount = 0)
      or length(trim(coalesce(deduction_note, ''))) >= 5
    ),
  constraint bmc_commission_payout_admin_fee_approval
    check (
      administrative_fee_amount = 0
      or length(trim(coalesce(admin_fee_approval_reference, ''))) >= 3
    )
);

create index if not exists bmc_commission_payouts_paid_at_idx
  on public.bmc_commission_payouts(paid_at desc);

alter table public.bmc_commission_payouts enable row level security;
revoke all on public.bmc_commission_payouts from public, anon, authenticated;

-- Retire the old payout RPC so a client cannot mark a commission paid without
-- recording deductions and confirming that the breakdown was disclosed.
revoke all on function public.admin_mark_bmc_commission_paid(uuid, text)
  from public, anon, authenticated;

do $service_role_revoke$
begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    execute 'revoke all on function public.admin_mark_bmc_commission_paid(uuid, text) from service_role';
  end if;
end;
$service_role_revoke$;

create or replace function public.admin_record_bmc_commission_payout(
  _commission_id uuid,
  _payout_reference text,
  _withholding_tax_amount numeric,
  _administrative_fee_amount numeric,
  _deduction_note text,
  _admin_fee_approval_reference text,
  _disclosed_to_partner boolean
)
returns numeric
language plpgsql
security definer
set search_path = ''
as $function$
declare
  actor uuid := auth.uid();
  commission_row public.bmc_division_commissions;
  payout_time timestamptz := now();
  net_amount numeric(14,2);
begin
  if actor is null or not (
    public.user_has_permission(actor, 'admin:manage_bmc_partners')
    or public.user_has_permission(actor, 'admin:all')
  ) then
    raise exception 'BMC commission management permission required';
  end if;

  if coalesce(length(trim(_payout_reference)), 0) < 3 then
    raise exception 'A payout reference is required';
  end if;
  if _withholding_tax_amount is null or _administrative_fee_amount is null
     or _withholding_tax_amount < 0 or _administrative_fee_amount < 0 then
    raise exception 'WHT and administrative-fee amounts must be zero or positive values';
  end if;
  if (_withholding_tax_amount + _administrative_fee_amount) > 0
     and length(trim(coalesce(_deduction_note, ''))) < 5 then
    raise exception 'A deduction explanation is required';
  end if;
  if _administrative_fee_amount > 0
     and length(trim(coalesce(_admin_fee_approval_reference, ''))) < 3 then
    raise exception 'A Finance administrative-fee approval reference is required';
  end if;
  if _disclosed_to_partner is distinct from true then
    raise exception 'The payout breakdown must be disclosed to the BMC partner before payout';
  end if;

  select * into commission_row
  from public.bmc_division_commissions
  where id = _commission_id
  for update;
  if not found or commission_row.status <> 'earned' then
    raise exception 'Commission is not available for payout or has already been processed';
  end if;
  if (_withholding_tax_amount + _administrative_fee_amount) > commission_row.commission_amount then
    raise exception 'Deductions cannot exceed the gross commission amount';
  end if;

  net_amount := round(commission_row.commission_amount - _withholding_tax_amount - _administrative_fee_amount, 2);

  insert into public.bmc_commission_payouts (
    commission_id, gross_commission_amount, withholding_tax_amount,
    administrative_fee_amount, deduction_note, admin_fee_approval_reference,
    disclosure_confirmed, disclosed_at, disclosed_by, payout_reference,
    paid_at, paid_by
  ) values (
    commission_row.id, commission_row.commission_amount,
    round(_withholding_tax_amount, 2), round(_administrative_fee_amount, 2),
    nullif(trim(coalesce(_deduction_note, '')), ''),
    nullif(trim(coalesce(_admin_fee_approval_reference, '')), ''),
    true, payout_time, actor, trim(_payout_reference), payout_time, actor
  );

  update public.bmc_division_commissions
  set status = 'paid', paid_at = payout_time, paid_by = actor,
      payout_reference = trim(_payout_reference)
  where id = commission_row.id;

  return net_amount;
end;
$function$;

revoke all on function public.admin_record_bmc_commission_payout(uuid, text, numeric, numeric, text, text, boolean)
  from public, anon;
grant execute on function public.admin_record_bmc_commission_payout(uuid, text, numeric, numeric, text, text, boolean)
  to authenticated;

create or replace function public.admin_list_bmc_division_commissions_with_payouts(_division text default null)
returns table (
  commission_id uuid,
  division text,
  referrer_user_id uuid,
  referrer_name text,
  source_type text,
  gross_customer_payment numeric,
  commission_rate numeric,
  commission_amount numeric,
  status text,
  payment_reference text,
  created_at timestamptz,
  paid_at timestamptz,
  payout_reference text,
  withholding_tax_amount numeric,
  administrative_fee_amount numeric,
  net_payable_amount numeric,
  deduction_note text,
  admin_fee_approval_reference text,
  disclosed_at timestamptz
)
language plpgsql
security definer
set search_path = ''
as $function$
declare
  actor uuid := auth.uid();
begin
  if actor is null or not (
    public.user_has_permission(actor, 'admin:manage_bmc_partners')
    or public.user_has_permission(actor, 'admin:all')
  ) then
    raise exception 'BMC commission management permission required';
  end if;
  if _division is not null and _division not in ('homes','agrovest','travels') then
    raise exception 'Invalid BMC commission division';
  end if;

  return query
  select c.id, c.division, c.referrer_user_id,
         nullif(trim(concat_ws(' ', p.first_name, p.last_name)), ''),
         c.source_type, c.gross_customer_payment, c.commission_rate,
         c.commission_amount, c.status, c.payment_reference,
         c.created_at, c.paid_at, c.payout_reference,
         payout.withholding_tax_amount, payout.administrative_fee_amount,
         payout.net_payable_amount, payout.deduction_note,
         payout.admin_fee_approval_reference, payout.disclosed_at
  from public.bmc_division_commissions c
  left join public.profiles p on p.id = c.referrer_user_id
  left join public.bmc_commission_payouts payout on payout.commission_id = c.id
  where _division is null or c.division = _division
  order by c.created_at desc;
end;
$function$;

revoke all on function public.admin_list_bmc_division_commissions_with_payouts(text) from public, anon;
grant execute on function public.admin_list_bmc_division_commissions_with_payouts(text) to authenticated;

create or replace function public.get_my_bmc_division_commission_details()
returns table (
  commission_id uuid,
  division text,
  source_type text,
  gross_customer_payment numeric,
  commission_rate numeric,
  commission_amount numeric,
  status text,
  payment_reference text,
  created_at timestamptz,
  paid_at timestamptz,
  payout_reference text,
  withholding_tax_amount numeric,
  administrative_fee_amount numeric,
  net_payable_amount numeric,
  deduction_note text,
  admin_fee_approval_reference text,
  disclosure_confirmed boolean,
  disclosed_at timestamptz
)
language plpgsql
security definer
set search_path = ''
as $function$
declare
  actor uuid := auth.uid();
begin
  if actor is null then
    raise exception 'Authentication required';
  end if;

  return query
  select c.id, c.division, c.source_type, c.gross_customer_payment,
         c.commission_rate, c.commission_amount, c.status, c.payment_reference,
         c.created_at, c.paid_at, c.payout_reference,
         payout.withholding_tax_amount, payout.administrative_fee_amount,
         payout.net_payable_amount, payout.deduction_note,
         payout.admin_fee_approval_reference, payout.disclosure_confirmed,
         payout.disclosed_at
  from public.bmc_division_commissions c
  left join public.bmc_commission_payouts payout on payout.commission_id = c.id
  where c.referrer_user_id = actor
  order by c.created_at desc;
end;
$function$;

revoke all on function public.get_my_bmc_division_commission_details() from public, anon;
grant execute on function public.get_my_bmc_division_commission_details() to authenticated;
