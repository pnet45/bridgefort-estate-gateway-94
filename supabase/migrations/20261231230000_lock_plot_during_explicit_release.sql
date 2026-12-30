-- Serialize explicit inventory release against allocation creation.
-- Allocation validation already locks the plot row; the release RPC must take
-- the same lock before checking for active allocations to avoid a release race.

create or replace function public.admin_release_estate_plot(
  _estate_plot_id uuid,
  _reason text
)
returns void
language plpgsql
security definer
set search_path = public
as $function$
declare
  v_plot_status text;
begin
  if auth.uid() is null
     or not (
       public.admin_has_permission('admin:manage_allocations', auth.uid())
       or public.admin_has_permission('admin:all', auth.uid())
     ) then
    raise exception 'Allocation management permission required' using errcode = '42501';
  end if;

  if length(btrim(coalesce(_reason, ''))) < 5 then
    raise exception 'Provide a release reason of at least five characters';
  end if;

  -- Match the row lock taken by validate_client_allocation_estate_plot().
  -- Whichever operation locks first completes before the other checks state.
  select p.plot_status
    into v_plot_status
  from public.estate_plots p
  where p.id = _estate_plot_id
  for update;

  if not found then
    raise exception 'Plot not found';
  end if;

  if exists (
    select 1 from public.client_allocations a
    where a.estate_plot_id = _estate_plot_id
      and a.allocation_status <> 'cancelled'
  ) then
    raise exception 'The plot cannot be released while an active client allocation exists';
  end if;

  if v_plot_status = 'available' then
    raise exception 'Plot is already available';
  end if;

  -- The setting is transaction-local and set only after permission, reason,
  -- row-lock and active-allocation checks have all succeeded.
  perform set_config('bridgefort.allow_estate_plot_release', 'on', true);

  update public.estate_plots
  set plot_status = 'available',
      notes = concat_ws(E'\\n', nullif(notes, ''), 'Inventory release: ' || btrim(_reason)),
      updated_by = auth.uid(),
      updated_at = now()
  where id = _estate_plot_id;
end;
$function$;

revoke all on function public.admin_release_estate_plot(uuid, text) from public, anon;
grant execute on function public.admin_release_estate_plot(uuid, text) to authenticated;
