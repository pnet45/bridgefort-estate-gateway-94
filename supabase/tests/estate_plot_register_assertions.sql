-- Behavioural checks for verified estate/block/plot register.
\set ON_ERROR_STOP on

insert into auth.users(id) values ('00000000-0000-0000-0000-000000000001');

-- Use a qualifying purchased order for the allocation integration tests.
insert into public.orders(id,user_id,amount_paid,payment_status,items)
values (
  '50000000-0000-0000-0000-000000000001',
  '00000000-0000-0000-0000-000000000001',
  100, 'paid', '[{"plot_id":"2"}]'::jsonb
);

-- Confirm the test fixture rejects allocation creation without a purchase.
do $order_guard$
begin
  begin
    insert into public.client_allocations(user_id,estate_name_snapshot)
    values ('00000000-0000-0000-0000-000000000001','Test Estate');
    raise exception 'Expected missing purchased order to be rejected';
  exception when raise_exception then
    if sqlerrm <> 'A purchased order is required for client allocation' then raise; end if;
  end;
end;
$order_guard$;
insert into public.estate(id,name,location) values
 ('10000000-0000-0000-0000-000000000001','Test Estate','Test location'),
 ('10000000-0000-0000-0000-000000000002','Other Estate','Other location');

insert into public.estate_blocks(id,estate_id,block_code,created_by,updated_by)
values ('20000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001','A',
        '00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000001');

-- A plot may be registered as unverified under an unverified block.
insert into public.estate_plots(id,estate_id,block_id,plot_number,created_by,updated_by)
values ('30000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001',
        '20000000-0000-0000-0000-000000000001','1',
        '00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000001');

-- A plot cannot be verified before its parent block.
do $$
begin
  begin
    update public.estate_plots
      set verification_status='verified',
          verified_by='00000000-0000-0000-0000-000000000001',
          verified_at=now()
      where id='30000000-0000-0000-0000-000000000001';
    raise exception 'Expected parent block verification guard to reject plot verification';
  exception when raise_exception then
    if sqlerrm not like 'A plot cannot be verified%' then raise; end if;
  end;
end;
$$;

update public.estate_blocks
set verification_status='verified',
    verified_by='00000000-0000-0000-0000-000000000001',
    verified_at=now(),
    updated_by='00000000-0000-0000-0000-000000000001'
where id='20000000-0000-0000-0000-000000000001';

update public.estate_plots
set verification_status='verified',
    verified_by='00000000-0000-0000-0000-000000000001',
    verified_at=now(),
    updated_by='00000000-0000-0000-0000-000000000001'
where id='30000000-0000-0000-0000-000000000001';

-- Cross-estate block/plot links must be rejected.
do $$
begin
  begin
    insert into public.estate_plots(estate_id,block_id,plot_number)
    values ('10000000-0000-0000-0000-000000000002',
            '20000000-0000-0000-0000-000000000001','X');
    raise exception 'Expected estate/block mismatch to be rejected';
  exception when raise_exception then
    if sqlerrm not like 'The selected block does not belong%' then raise; end if;
  end;
end;
$$;

-- Verified parent block cannot be downgraded while verified plots remain.
do $$
begin
  begin
    update public.estate_blocks set verification_status='rejected'
    where id='20000000-0000-0000-0000-000000000001';
    raise exception 'Expected verified block downgrade to be rejected';
  exception when raise_exception then
    if sqlerrm not like 'A block with verified plots%' then raise; end if;
  end;
end;
$$;

-- A block containing plot records cannot be re-parented.
do $$
begin
  begin
    update public.estate_blocks
    set estate_id='10000000-0000-0000-0000-000000000002'
    where id='20000000-0000-0000-0000-000000000001';
    raise exception 'Expected block re-parenting to be rejected';
  exception when raise_exception then
    if sqlerrm not like 'A block with registered plots%' then raise; end if;
  end;
end;
$$;

-- Duplicate plot numbers within a block must be rejected.
do $$
begin
  begin
    insert into public.estate_plots(estate_id,block_id,plot_number)
    values ('10000000-0000-0000-0000-000000000001',
            '20000000-0000-0000-0000-000000000001','1');
    raise exception 'Expected duplicate block/plot number to be rejected';
  exception when unique_violation then null;
  end;
end;
$$;

-- Initial state and subsequent status changes must be audited.
update public.estate_plots
set plot_status='reserved',
    updated_by='00000000-0000-0000-0000-000000000001',
    notes='Reserved in disposable migration test'
where id='30000000-0000-0000-0000-000000000001';

do $$
begin
  if (select count(*) from public.estate_plot_status_history
      where plot_id='30000000-0000-0000-0000-000000000001') <> 2 then
    raise exception 'Expected creation and status-change audit rows';
  end if;
  if not exists (
    select 1 from public.estate_plot_status_history
    where plot_id='30000000-0000-0000-0000-000000000001'
      and previous_status='available' and new_status='reserved'
  ) then
    raise exception 'Expected available-to-reserved history entry';
  end if;
end;
$$;

select 'estate plot register migration behavioural tests passed' as result;

-- Client allocation integration: verified plot must be available and single-assignment.
set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000001';

insert into public.estate_plots(
  id, estate_id, block_id, plot_number, plot_status, verification_status,
  verified_by, verified_at, created_by, updated_by
) values (
  '30000000-0000-0000-0000-000000000002',
  '10000000-0000-0000-0000-000000000001',
  '20000000-0000-0000-0000-000000000001',
  '2', 'available', 'verified',
  '00000000-0000-0000-0000-000000000001', now(),
  '00000000-0000-0000-0000-000000000001',
  '00000000-0000-0000-0000-000000000001'
);

insert into public.client_allocations(
  id,user_id,estate_id,order_id,estate_plot_id,plot_id,estate_name_snapshot,allocation_status,created_by,updated_by
) values (
  '40000000-0000-0000-0000-000000000001',
  '00000000-0000-0000-0000-000000000001',
  '10000000-0000-0000-0000-000000000001',
  '50000000-0000-0000-0000-000000000001',
  '30000000-0000-0000-0000-000000000002',
  '2','Test Estate','pending',
  '00000000-0000-0000-0000-000000000001',
  '00000000-0000-0000-0000-000000000001'
);

do $$
begin
  if (select plot_status from public.estate_plots where id='30000000-0000-0000-0000-000000000002') <> 'reserved' then
    raise exception 'A pending client allocation should reserve its registered plot';
  end if;
end;
$$;

-- A second active allocation cannot claim a plot already reserved by a client.
do $$
begin
  begin
    insert into public.client_allocations(user_id,estate_id,order_id,estate_plot_id,plot_id,estate_name_snapshot,allocation_status)
    values ('00000000-0000-0000-0000-000000000001',
            '10000000-0000-0000-0000-000000000001',
            '50000000-0000-0000-0000-000000000001',
            '30000000-0000-0000-0000-000000000002','2','Test Estate','allocated');
    raise exception 'Expected duplicate active plot allocation to be rejected';
  exception when raise_exception then
    if sqlerrm not like 'The selected plot is not available%' then raise; end if;
  end;
end;
$$;

-- The release routine must refuse to release an active client allocation.
do $$
begin
  begin
    perform public.admin_release_estate_plot(
      '30000000-0000-0000-0000-000000000002',
      'Attempt release while client allocation is still active'
    );
    raise exception 'Expected active allocation release to be rejected';
  exception when raise_exception then
    if sqlerrm not like 'The plot cannot be released while an active%' then raise; end if;
  end;
end;
$$;

-- Cancellation does not release inventory automatically.
update public.client_allocations
set allocation_status='cancelled', updated_by='00000000-0000-0000-0000-000000000001'
where id='40000000-0000-0000-0000-000000000001';

-- Keep the audit link even after cancellation; it cannot be cleared or repointed.
do $$
begin
  begin
    update public.client_allocations set estate_plot_id=null
    where id='40000000-0000-0000-0000-000000000001';
    raise exception 'Expected registered plot link removal to be rejected';
  exception when raise_exception then
    if sqlerrm not like 'A registered plot link cannot be removed%' then raise; end if;
  end;
end;
$$;

do $$
begin
  if (select plot_status from public.estate_plots where id='30000000-0000-0000-0000-000000000002') <> 'reserved' then
    raise exception 'Cancellation must not automatically release plot inventory';
  end if;
end;
$$;

-- Direct status updates cannot release a cancelled allocation's plot.
-- The release RPC is the only route that records a reason and sets the guarded
-- transaction-local capability.
do $guard$
begin
  begin
    update public.estate_plots
    set plot_status='available', updated_by='00000000-0000-0000-0000-000000000001'
    where id='30000000-0000-0000-0000-000000000002';
    raise exception 'Expected direct plot release to be rejected';
  exception when raise_exception then
    if sqlerrm not like 'Use the authorised plot release action%' then raise; end if;
  end;
end;
$guard$;

select public.admin_release_estate_plot(
  '30000000-0000-0000-0000-000000000002',
  'Verified cancellation; plot confirmed free for reallocation'
);

do $$
begin
  if (select plot_status from public.estate_plots where id='30000000-0000-0000-0000-000000000002') <> 'available' then
    raise exception 'Explicit authorised release should make the plot available';
  end if;
end;
$$;

-- The same plot can be reallocated only after the explicit release.
insert into public.client_allocations(
  user_id,estate_id,order_id,estate_plot_id,plot_id,estate_name_snapshot,allocation_status,created_by,updated_by
) values (
  '00000000-0000-0000-0000-000000000001',
  '10000000-0000-0000-0000-000000000001',
  '50000000-0000-0000-0000-000000000001',
  '30000000-0000-0000-0000-000000000002',
  '2','Test Estate','allocated',
  '00000000-0000-0000-0000-000000000001',
  '00000000-0000-0000-0000-000000000001'
);

do $$
begin
  if (select plot_status from public.estate_plots where id='30000000-0000-0000-0000-000000000002') <> 'allocated' then
    raise exception 'Allocated client record should update plot inventory status';
  end if;
end;
$$;

select 'client allocation plot-link behavioural tests passed' as result;
