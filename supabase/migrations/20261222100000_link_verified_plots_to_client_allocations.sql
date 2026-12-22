-- Link verified survey-backed plots to client allocation records.
-- Legacy allocations remain unchanged and are not guessed/backfilled.

alter table public.client_allocations
  add column if not exists estate_plot_id uuid
  references public.estate_plots(id) on delete restrict;

create index if not exists client_allocations_estate_plot_idx
  on public.client_allocations(estate_plot_id)
  where estate_plot_id is not null;

create unique index if not exists client_allocations_one_active_plot_uidx
  on public.client_allocations(estate_plot_id)
  where estate_plot_id is not null and allocation_status <> 'cancelled';

-- The history function is trigger-only. It must not be callable as an RPC.
revoke all on function public.audit_estate_plot_status_change() from public, anon, authenticated;

create or replace function public.validate_client_allocation_estate_plot()
returns trigger
language plpgsql
security definer
set search_path = public
as $function$
declare
  v_plot public.estate_plots%rowtype;
begin
  if new.estate_plot_id is null then
    return new;
  end if;

  if tg_op = 'UPDATE' then
    if old.estate_plot_id is not null
       and old.estate_plot_id is distinct from new.estate_plot_id
       and old.allocation_status <> 'cancelled' then
      raise exception 'Cancel the existing allocation before changing its registered plot';
    end if;
  end if;

  select p.* into v_plot
  from public.estate_plots p
  join public.estate_blocks b on b.id = p.block_id and b.estate_id = p.estate_id
  where p.id = new.estate_plot_id
    and p.estate_id = new.estate_id
    and p.verification_status = 'verified'
    and b.verification_status = 'verified'
  for update of p;

  if not found then
    raise exception 'Select a verified plot from a verified block in the selected estate';
  end if;

  if new.allocation_status <> 'cancelled' then
    if tg_op = 'INSERT' then
      if v_plot.plot_status <> 'available' then
        raise exception 'The selected plot is not available for allocation';
      end if;
    elsif old.estate_plot_id is distinct from new.estate_plot_id then
      if v_plot.plot_status <> 'available' then
        raise exception 'The selected plot is not available for allocation';
      end if;
    end if;
  end if;

  return new;
end;
$function$;

revoke all on function public.validate_client_allocation_estate_plot() from public, anon, authenticated;

drop trigger if exists client_allocation_validate_estate_plot on public.client_allocations;
create trigger client_allocation_validate_estate_plot
before insert or update of estate_id, estate_plot_id, allocation_status
on public.client_allocations
for each row execute function public.validate_client_allocation_estate_plot();

create or replace function public.sync_client_allocation_plot_status()
returns trigger
language plpgsql
security definer
set search_path = public
as $function$
declare
  v_plot_status text;
begin
  -- Cancellation deliberately does not release inventory.
  if new.estate_plot_id is null or new.allocation_status = 'cancelled' then
    return new;
  end if;

  v_plot_status := case new.allocation_status
    when 'pending' then 'reserved'
    when 'allocated' then 'allocated'
    when 'possession_ready' then 'possession_ready'
    when 'possessed' then 'possessed'
  end;

  update public.estate_plots
  set plot_status = v_plot_status,
      updated_by = coalesce(new.updated_by, auth.uid()),
      updated_at = now()
  where id = new.estate_plot_id
    and plot_status is distinct from v_plot_status;

  return new;
end;
$function$;

revoke all on function public.sync_client_allocation_plot_status() from public, anon, authenticated;

drop trigger if exists client_allocation_sync_estate_plot_status on public.client_allocations;
create trigger client_allocation_sync_estate_plot_status
after insert or update of estate_plot_id, allocation_status
on public.client_allocations
for each row execute function public.sync_client_allocation_plot_status();

-- Prevent direct status edits from making an actively allocated plot available.
create or replace function public.prevent_active_estate_plot_release()
returns trigger
language plpgsql
set search_path = public
as $function$
begin
  if new.plot_status = 'available'
     and old.plot_status <> 'available'
     and exists (
       select 1 from public.client_allocations a
       where a.estate_plot_id = old.id
         and a.allocation_status <> 'cancelled'
     ) then
    raise exception 'Cancel the active client allocation before releasing this plot';
  end if;
  return new;
end;
$function$;

revoke all on function public.prevent_active_estate_plot_release() from public, anon, authenticated;

drop trigger if exists prevent_active_estate_plot_release on public.estate_plots;
create trigger prevent_active_estate_plot_release
before update of plot_status on public.estate_plots
for each row execute function public.prevent_active_estate_plot_release();

-- Explicit release is a separate, audited action after all client allocations
-- linked to the plot have been cancelled.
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

  update public.estate_plots
  set plot_status = 'available',
      notes = concat_ws(E'\n', nullif(notes, ''), 'Inventory release: ' || btrim(_reason)),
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
