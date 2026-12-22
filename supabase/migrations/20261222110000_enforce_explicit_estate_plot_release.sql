-- Enforce explicit, reason-bearing inventory release at the database boundary.
-- Direct table updates cannot make a non-available plot available. Only the
-- permission-checked admin_release_estate_plot RPC sets the transaction-local
-- capability consumed by the trigger.

create or replace function public.prevent_active_estate_plot_release()
returns trigger
language plpgsql
set search_path = public
as $function$
begin
  if new.plot_status = 'available' and old.plot_status <> 'available' then
    if current_setting('bridgefort.allow_estate_plot_release', true) is distinct from 'on' then
      raise exception 'Use the authorised plot release action and provide a reason';
    end if;

    if exists (
      select 1 from public.client_allocations a
      where a.estate_plot_id = old.id
        and a.allocation_status <> 'cancelled'
    ) then
      raise exception 'Cancel the active client allocation before releasing this plot';
    end if;
  end if;
  return new;
end;
$function$;

revoke all on function public.prevent_active_estate_plot_release() from public, anon, authenticated;

create or replace function public.admin_release_estate_plot(
  _estate_plot_id uuid,
  _reason text
)
returns void
language plpgsql
security definer
set search_path = public
as $function$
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

  if exists (
    select 1 from public.client_allocations a
    where a.estate_plot_id = _estate_plot_id
      and a.allocation_status <> 'cancelled'
  ) then
    raise exception 'The plot cannot be released while an active client allocation exists';
  end if;

  -- The setting is transaction-local and is set only inside this
  -- permission-checked function immediately before the guarded update.
  perform set_config('bridgefort.allow_estate_plot_release', 'on', true);

  update public.estate_plots
  set plot_status = 'available',
      notes = concat_ws(E'\\n', nullif(notes, ''), 'Inventory release: ' || btrim(_reason)),
      updated_by = auth.uid(),
      updated_at = now()
  where id = _estate_plot_id
    and plot_status <> 'available';

  if not found then
    raise exception 'Plot not found or already available';
  end if;
end;
$function$;

revoke all on function public.admin_release_estate_plot(uuid, text) from public, anon;
grant execute on function public.admin_release_estate_plot(uuid, text) to authenticated;
