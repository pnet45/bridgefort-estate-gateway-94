

-- The explicit release routine must lock the plot row before checking active allocations.
do $release_lock$
declare
  v_definition text;
  v_lock_position integer;
  v_allocation_check_position integer;
begin
  select pg_get_functiondef('public.admin_release_estate_plot(uuid,text)'::regprocedure)
    into v_definition;
  v_lock_position := position('FOR UPDATE' in upper(v_definition));
  v_allocation_check_position := position('FROM PUBLIC.CLIENT_ALLOCATIONS' in upper(v_definition));
  if v_lock_position = 0 or v_allocation_check_position = 0
     or v_lock_position > v_allocation_check_position then
    raise exception 'Explicit plot release must lock the plot before checking active allocations';
  end if;
end;
$release_lock$;

select 'estate plot release concurrency assertion passed' as result;
