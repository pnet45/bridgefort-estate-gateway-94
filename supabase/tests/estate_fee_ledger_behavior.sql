-- Behavioral / RLS tests run only in the disposable PostgreSQL workflow.
\set ON_ERROR_STOP on

-- Finance administrator explicitly assigns the fee to the paid customer order.
set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000099';
select (public.admin_create_estate_fee_obligation(
  '00000000-0000-0000-0000-000000000011',
  '00000000-0000-0000-0000-000000000013',
  1000,
  null,
  'Test development levy'
)->>'id') as obligation_id \gset
select set_config('test.estate_fee_obligation_id', :'obligation_id', false);

do $$
begin
  if (select count(*) from public.admin_list_estate_fee_orders()) <> 2 then
    raise exception 'Finance order listing did not return both eligible customer orders';
  end if;
  begin
    perform public.admin_create_estate_fee_obligation(
      '00000000-0000-0000-0000-000000000011',
      '00000000-0000-0000-0000-000000000013',
      1000,
      null,
      null
    );
    raise exception 'Duplicate active fee assignment should have been rejected';
  exception when unique_violation then
    null;
  end;
end;
$$;
reset role;
reset request.jwt.claim.sub;

-- A real object row is required before a customer can submit a receipt path.
insert into storage.objects(bucket_id,name)
values (
  'bank-transfer-receipts',
  '00000000-0000-0000-0000-000000000001/00000000-0000-0000-0000-000000000011/estate-fees/' || :'obligation_id' || '/receipt.pdf'
);

-- Customer one can see their obligation and submit only pending bank-transfer evidence.
set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000001';

do $$
begin
  if (select count(*) from public.estate_fee_obligations) <> 1 then
    raise exception 'Customer cannot read their own estate fee obligation';
  end if;
  if (select count(*) from public.estate_fee_payments) <> 0 then
    raise exception 'Unexpected estate fee payment row before submission';
  end if;
  begin
    perform public.admin_list_estate_fee_orders();
    raise exception 'A customer must not use the finance order listing RPC';
  exception when insufficient_privilege then
    null;
  end;
end;
$$;

insert into public.estate_fee_payments(
  obligation_id,user_id,amount,payment_method,transfer_reference,transfer_date,receipt_path,status
) values (
  :'obligation_id',
  '00000000-0000-0000-0000-000000000001',
  600,
  'bank_transfer',
  'CLIENT-REF-001',
  current_date,
  '00000000-0000-0000-0000-000000000001/00000000-0000-0000-0000-000000000011/estate-fees/' || :'obligation_id' || '/receipt.pdf',
  'pending'
);

do $$
begin
  begin
    insert into public.estate_fee_payments(
      obligation_id,user_id,amount,payment_method,transfer_reference,transfer_date,receipt_path,status
    ) values (
      current_setting('test.estate_fee_obligation_id')::uuid,
      '00000000-0000-0000-0000-000000000001',
      500,
      'bank_transfer',
      'CLIENT-REF-002',
      current_date,
      '00000000-0000-0000-0000-000000000001/00000000-0000-0000-0000-000000000011/estate-fees/' || current_setting('test.estate_fee_obligation_id') || '/receipt.pdf',
      'pending'
    );
    raise exception 'Overpayment should have been rejected';
  exception when sqlstate '22023' then
    null;
  end;

  begin
    insert into public.estate_fee_payments(
      obligation_id,user_id,amount,payment_method,transfer_reference,transfer_date,receipt_path,status
    ) values (
      current_setting('test.estate_fee_obligation_id')::uuid,
      '00000000-0000-0000-0000-000000000001',
      1,
      'bank_transfer',
      'CLIENT-REF-001',
      current_date,
      '00000000-0000-0000-0000-000000000001/00000000-0000-0000-0000-000000000011/estate-fees/' || current_setting('test.estate_fee_obligation_id') || '/receipt.pdf',
      'pending'
    );
    raise exception 'Duplicate transfer reference should have been rejected';
  exception when unique_violation then
    null;
  end;

  begin
    update public.estate_fee_payments set status = 'approved';
    raise exception 'Customers must not directly update submitted fee payments';
  exception when insufficient_privilege then
    null;
  end;
end;
$$;
reset role;
reset request.jwt.claim.sub;

-- Finance records a verified cash/POS/etc payment and rejects the customer submission.
set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000099';
select public.admin_record_estate_fee_payment(
  :'obligation_id', 200, 'cash', 'CASH-REC-001', current_date, 'Cash received and receipted'
);
select public.admin_decide_estate_fee_payment(
  (select id from public.estate_fee_payments where transfer_reference = 'CLIENT-REF-001'),
  'rejected',
  'Receipt did not match cleared funds'
);

do $$
begin
  if (select count(*) from public.estate_fee_payments where status = 'approved' and payment_method = 'cash') <> 1 then
    raise exception 'Finance-recorded approved payment was not stored';
  end if;
  if (select count(*) from public.estate_fee_payments where status = 'rejected') <> 1 then
    raise exception 'Rejected customer submission was not retained';
  end if;
  if (select count(*) from public.estate_fee_payment_events) <> 3 then
    raise exception 'Payment submission and finance decisions were not audited';
  end if;
  if (select count(*) from public.estate_fee_payments where status = 'pending') <> 0 then
    raise exception 'Processed payment should no longer be pending';
  end if;
end;
$$;
reset role;
reset request.jwt.claim.sub;

-- A different customer cannot see customer one's obligation, payments, or events.
set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000002';
do $$
begin
  if (select count(*) from public.estate_fee_obligations) <> 0
    or (select count(*) from public.estate_fee_payments) <> 0
    or (select count(*) from public.estate_fee_payment_events) <> 0 then
    raise exception 'Cross-customer estate fee ledger data leaked through RLS';
  end if;
end;
$$;
reset role;
reset request.jwt.claim.sub;

-- Finance administrators can read the ledger and audit trail.
set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000099';
do $$
begin
  if (select count(*) from public.estate_fee_obligations) <> 1
    or (select count(*) from public.estate_fee_payments) <> 2
    or (select count(*) from public.estate_fee_payment_events) <> 3 then
    raise exception 'Finance administrator cannot read the full estate fee ledger';
  end if;
end;
$$;
reset role;
reset request.jwt.claim.sub;
