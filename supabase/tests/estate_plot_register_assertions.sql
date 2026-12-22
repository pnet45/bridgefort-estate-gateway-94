-- Behavioural checks for verified estate/block/plot register.
\set ON_ERROR_STOP on

insert into auth.users(id) values ('00000000-0000-0000-0000-000000000001');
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
