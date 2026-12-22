-- Verified Estate → Block → Plot inventory foundation.
-- This migration creates an independent, plot-level register. It deliberately
-- does not infer blocks or plot numbers from estate totals or order quantities.
-- Existing estate, order, and client allocation records are not backfilled.

create table if not exists public.estate_blocks (
  id uuid primary key default gen_random_uuid(),
  estate_id uuid not null references public.estate(id) on delete restrict,
  block_code text not null,
  block_name text,
  survey_reference text,
  verification_status text not null default 'unverified'
    check (verification_status in ('unverified','pending_review','verified','rejected')),
  verified_by uuid references auth.users(id) on delete set null,
  verified_at timestamptz,
  notes text,
  created_by uuid references auth.users(id) on delete set null,
  updated_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint estate_blocks_code_not_blank check (length(btrim(block_code)) > 0),
  constraint estate_blocks_estate_code_unique unique (estate_id, block_code),
  constraint estate_blocks_verified_metadata check (
    verification_status <> 'verified' or (verified_by is not null and verified_at is not null)
  )
);

create index if not exists estate_blocks_estate_status_idx
  on public.estate_blocks(estate_id, verification_status);

create table if not exists public.estate_plots (
  id uuid primary key default gen_random_uuid(),
  estate_id uuid not null references public.estate(id) on delete restrict,
  block_id uuid not null references public.estate_blocks(id) on delete restrict,
  plot_number text not null,
  plot_status text not null default 'available'
    check (plot_status in ('available','reserved','sold','allocated','possession_ready','possessed')),
  verification_status text not null default 'unverified'
    check (verification_status in ('unverified','pending_review','verified','rejected')),
  survey_reference text,
  source_reference text,
  area numeric(14,2),
  area_unit text,
  notes text,
  verified_by uuid references auth.users(id) on delete set null,
  verified_at timestamptz,
  created_by uuid references auth.users(id) on delete set null,
  updated_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint estate_plots_number_not_blank check (length(btrim(plot_number)) > 0),
  constraint estate_plots_area_positive check (area is null or area > 0),
  constraint estate_plots_estate_block_consistency unique (id, estate_id, block_id),
  constraint estate_plots_block_number_unique unique (block_id, plot_number),
  constraint estate_plots_verified_metadata check (
    verification_status <> 'verified' or (verified_by is not null and verified_at is not null)
  )
);

create index if not exists estate_plots_estate_status_idx
  on public.estate_plots(estate_id, plot_status);
create index if not exists estate_plots_block_status_idx
  on public.estate_plots(block_id, plot_status);

-- Keep the parent estate identity immutable once a block exists. This prevents
-- later block edits from silently making existing plot-to-estate links invalid.
create or replace function public.prevent_estate_block_reparenting()
returns trigger
language plpgsql
set search_path = public
as $function$
begin
  if new.estate_id is distinct from old.estate_id
     and exists (select 1 from public.estate_plots p where p.block_id = old.id) then
    raise exception 'A block with registered plots cannot be moved to another estate';
  end if;
  return new;
end;
$function$;

drop trigger if exists estate_block_estate_immutable on public.estate_blocks;
create trigger estate_block_estate_immutable
before update of estate_id on public.estate_blocks
for each row execute function public.prevent_estate_block_reparenting();

-- A verified block cannot be downgraded while it contains verified plots.
create or replace function public.protect_verified_estate_block()
returns trigger
language plpgsql
set search_path = public
as $function$
begin
  if old.verification_status = 'verified'
     and new.verification_status <> 'verified'
     and exists (
       select 1 from public.estate_plots p
       where p.block_id = old.id and p.verification_status = 'verified'
     ) then
    raise exception 'A block with verified plots cannot lose verified status until its plots are reviewed';
  end if;
  return new;
end;
$function$;

drop trigger if exists estate_block_verified_protection on public.estate_blocks;
create trigger estate_block_verified_protection
before update of verification_status on public.estate_blocks
for each row execute function public.protect_verified_estate_block();

-- Prevent a plot from being attached to a block belonging to another estate.
create or replace function public.validate_estate_plot_block()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if not exists (
    select 1 from public.estate_blocks b
    where b.id = new.block_id and b.estate_id = new.estate_id
  ) then
    raise exception 'The selected block does not belong to the selected estate';
  end if;

  if new.verification_status = 'verified'
     and not exists (
       select 1 from public.estate_blocks b
       where b.id = new.block_id
         and b.estate_id = new.estate_id
         and b.verification_status = 'verified'
     ) then
    raise exception 'A plot cannot be verified until its parent block is verified';
  end if;
  return new;
end;
$$;

drop trigger if exists estate_plot_block_consistency on public.estate_plots;
create trigger estate_plot_block_consistency
before insert or update on public.estate_plots
for each row execute function public.validate_estate_plot_block();

-- Keep a durable history of plot state changes. Cancellation of a client
-- allocation is not itself a plot state: an authorised operator must explicitly
-- verify and release the plot by changing its inventory status to available.
create table if not exists public.estate_plot_status_history (
  id uuid primary key default gen_random_uuid(),
  plot_id uuid not null references public.estate_plots(id) on delete restrict,
  previous_status text,
  new_status text not null
    check (new_status in ('available','reserved','sold','allocated','possession_ready','possessed')),
  reason text,
  source_reference text,
  changed_by uuid references auth.users(id) on delete set null,
  changed_at timestamptz not null default now()
);

create index if not exists estate_plot_status_history_plot_idx
  on public.estate_plot_status_history(plot_id, changed_at desc);

create or replace function public.audit_estate_plot_status_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    insert into public.estate_plot_status_history
      (plot_id, previous_status, new_status, reason, source_reference, changed_by)
    values
      (new.id, null, new.plot_status, 'Plot register record created', new.source_reference,
       coalesce(new.updated_by, new.created_by));
  elsif old.plot_status is distinct from new.plot_status then
    insert into public.estate_plot_status_history
      (plot_id, previous_status, new_status, reason, source_reference, changed_by)
    values
      (new.id, old.plot_status, new.plot_status, new.notes, new.source_reference, new.updated_by);
  end if;
  return new;
end;
$$;

drop trigger if exists estate_plot_status_audit on public.estate_plots;
create trigger estate_plot_status_audit
after insert or update of plot_status on public.estate_plots
for each row execute function public.audit_estate_plot_status_change();

alter table public.estate_blocks enable row level security;
alter table public.estate_plots enable row level security;
alter table public.estate_plot_status_history enable row level security;

drop policy if exists "Authorized admins can view estate blocks" on public.estate_blocks;
create policy "Authorized admins can view estate blocks"
on public.estate_blocks for select to authenticated
using (public.admin_has_permission('admin:view_allocations')
  or public.admin_has_permission('admin:manage_allocations')
  or public.admin_has_permission('admin:all'));

drop policy if exists "Authorized admins can manage estate blocks" on public.estate_blocks;
create policy "Authorized admins can manage estate blocks"
on public.estate_blocks for all to authenticated
using (public.admin_has_permission('admin:manage_allocations') or public.admin_has_permission('admin:all'))
with check (public.admin_has_permission('admin:manage_allocations') or public.admin_has_permission('admin:all'));

drop policy if exists "Authorized admins can view estate plots" on public.estate_plots;
create policy "Authorized admins can view estate plots"
on public.estate_plots for select to authenticated
using (public.admin_has_permission('admin:view_allocations')
  or public.admin_has_permission('admin:manage_allocations')
  or public.admin_has_permission('admin:all'));

drop policy if exists "Authorized admins can manage estate plots" on public.estate_plots;
create policy "Authorized admins can manage estate plots"
on public.estate_plots for all to authenticated
using (public.admin_has_permission('admin:manage_allocations') or public.admin_has_permission('admin:all'))
with check (public.admin_has_permission('admin:manage_allocations') or public.admin_has_permission('admin:all'));

drop policy if exists "Authorized admins can view estate plot status history" on public.estate_plot_status_history;
create policy "Authorized admins can view estate plot status history"
on public.estate_plot_status_history for select to authenticated
using (public.admin_has_permission('admin:view_allocations')
  or public.admin_has_permission('admin:manage_allocations')
  or public.admin_has_permission('admin:all'));

grant select, insert, update, delete on public.estate_blocks to authenticated;
grant select, insert, update, delete on public.estate_plots to authenticated;
grant select on public.estate_plot_status_history to authenticated;

-- No inventory rows are seeded here. Verified survey/layout input is required.
