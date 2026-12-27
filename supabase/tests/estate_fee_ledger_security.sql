-- Run after the estate fee ledger and private RPC boundary migrations in a disposable test database.
-- Catalog-only checks: no production rows are inserted or modified.
do $$
begin
  if not (select c.relrowsecurity from pg_class c where c.oid = 'public.estate_fee_obligations'::regclass) then
    raise exception 'RLS is not enabled on estate_fee_obligations';
  end if;
  if not (select c.relrowsecurity from pg_class c where c.oid = 'public.estate_fee_payments'::regclass) then
    raise exception 'RLS is not enabled on estate_fee_payments';
  end if;
  if not (select c.relrowsecurity from pg_class c where c.oid = 'public.estate_fee_payment_events'::regclass) then
    raise exception 'RLS is not enabled on estate_fee_payment_events';
  end if;

  if has_table_privilege('anon', 'public.estate_fee_obligations', 'select')
    or has_table_privilege('anon', 'public.estate_fee_payments', 'select')
    or has_table_privilege('anon', 'public.estate_fee_payment_events', 'select') then
    raise exception 'Anonymous role must not read estate fee ledger tables';
  end if;

  if has_table_privilege('authenticated', 'public.estate_fee_obligations', 'insert')
    or has_table_privilege('authenticated', 'public.estate_fee_obligations', 'update')
    or has_table_privilege('authenticated', 'public.estate_fee_obligations', 'delete') then
    raise exception 'Authenticated clients must not write fee obligations directly';
  end if;

  if has_table_privilege('authenticated', 'public.estate_fee_payments', 'update')
    or has_table_privilege('authenticated', 'public.estate_fee_payments', 'delete') then
    raise exception 'Authenticated clients must not modify or delete submitted fee payments';
  end if;

  if has_function_privilege('anon', 'public.admin_list_estate_fee_orders()', 'execute')
    or has_function_privilege('anon', 'public.admin_create_estate_fee_obligation(uuid,uuid,numeric,date,text)', 'execute')
    or has_function_privilege('anon', 'public.admin_decide_estate_fee_payment(uuid,text,text)', 'execute')
    or has_function_privilege('anon', 'public.admin_record_estate_fee_payment(uuid,numeric,text,text,date,text)', 'execute') then
    raise exception 'Anonymous role must not execute estate fee admin RPCs';
  end if;

  if not has_function_privilege('authenticated', 'public.admin_list_estate_fee_orders()', 'execute')
    or not has_function_privilege('authenticated', 'public.admin_create_estate_fee_obligation(uuid,uuid,numeric,date,text)', 'execute')
    or not has_function_privilege('authenticated', 'public.admin_decide_estate_fee_payment(uuid,text,text)', 'execute')
    or not has_function_privilege('authenticated', 'public.admin_record_estate_fee_payment(uuid,numeric,text,text,date,text)', 'execute') then
    raise exception 'Authenticated role must be able to call permission-checked estate fee RPCs';
  end if;

  if exists (
    select 1 from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname in (
        'admin_list_estate_fee_orders',
        'admin_create_estate_fee_obligation',
        'admin_record_estate_fee_payment',
        'admin_decide_estate_fee_payment'
      )
      and p.prosecdef
  ) then
    raise exception 'Public estate fee RPC wrappers must run as SECURITY INVOKER';
  end if;

  if (
    select count(*) from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'private'
      and p.proname in (
        'admin_list_estate_fee_orders',
        'admin_create_estate_fee_obligation',
        'admin_record_estate_fee_payment',
        'admin_decide_estate_fee_payment'
      )
      and p.prosecdef
  ) <> 4 then
    raise exception 'Privileged estate fee RPC implementations must remain in private SECURITY DEFINER routines';
  end if;

  if has_function_privilege('anon', 'private.admin_create_estate_fee_obligation(uuid,uuid,numeric,date,text)', 'execute')
    or has_function_privilege('anon', 'private.admin_record_estate_fee_payment(uuid,numeric,text,text,date,text)', 'execute')
    or has_function_privilege('anon', 'private.admin_decide_estate_fee_payment(uuid,text,text)', 'execute') then
    raise exception 'Anonymous role must not execute private estate fee routines';
  end if;

  if not exists (
    select 1 from pg_trigger
    where tgrelid = 'public.estate_fee_payments'::regclass
      and tgname = 'estate_fee_payment_validate'
      and not tgisinternal
  ) then
    raise exception 'Estate fee payment validation trigger is missing';
  end if;

  if not exists (
    select 1 from pg_trigger
    where tgrelid = 'public.estate_fee_payments'::regclass
      and tgname = 'estate_fee_payment_audit'
      and not tgisinternal
  ) then
    raise exception 'Estate fee payment audit trigger is missing';
  end if;
end;
$$;
