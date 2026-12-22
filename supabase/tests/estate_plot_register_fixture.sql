-- Minimal disposable Supabase-compatible fixture for estate plot register migration tests.
\set ON_ERROR_STOP on

create role anon nologin;
create role authenticated nologin;
create schema auth;
create table auth.users (id uuid primary key);
create or replace function auth.uid()
returns uuid language sql stable
as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;

create table public.estate (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  location text
);

create or replace function public.admin_has_permission(_permission text, _user_id uuid default auth.uid())
returns boolean language sql stable
as $$ select true $$;

grant usage on schema public, auth to authenticated;
grant select on public.estate to authenticated;

-- Minimal purchased-order shape and the production allocation-order guard.
create table public.orders (
  id uuid primary key,
  user_id uuid not null references auth.users(id),
  amount_paid numeric not null default 0,
  payment_status text,
  items jsonb not null default '[]'::jsonb
);

-- Minimal allocation table used by the follow-on plot-link migration tests.
create table public.client_allocations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id),
  estate_id uuid references public.estate(id),
  order_id uuid references public.orders(id),
  property_id text,
  plot_id text,
  estate_name_snapshot text not null,
  allocation_status text not null default 'pending'
    check (allocation_status in ('pending','allocated','possession_ready','possessed','cancelled')),
  updated_by uuid references auth.users(id),
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Mirror the production purchased-order validation trigger so allocation tests
-- cannot pass using an allocation that production would reject.
create or replace function public.validate_client_allocation_order()
returns trigger
language plpgsql
set search_path = public, pg_catalog
as $$
declare
  order_row public.orders%rowtype;
  has_verified_item boolean := false;
begin
  if new.order_id is null then
    raise exception 'A purchased order is required for client allocation';
  end if;

  select * into order_row from public.orders where id = new.order_id;
  if not found then
    raise exception 'The selected purchased order could not be verified';
  end if;

  if order_row.user_id is distinct from new.user_id then
    raise exception 'The selected order does not belong to the selected client';
  end if;

  if not (
    coalesce(order_row.amount_paid, 0) > 0
    or lower(coalesce(order_row.payment_status, '')) in ('paid', 'completed', 'awaiting_approval')
  ) then
    raise exception 'The selected order does not have a qualifying payment';
  end if;

  if new.property_id is not null then
    select exists (
      select 1 from jsonb_array_elements(
        case when jsonb_typeof(order_row.items) = 'array' then order_row.items else '[]'::jsonb end
      ) as item
      where item->>'property_id' = new.property_id
    ) into has_verified_item;
  else
    select exists (
      select 1 from jsonb_array_elements(
        case when jsonb_typeof(order_row.items) = 'array' then order_row.items else '[]'::jsonb end
      ) as item
      where nullif(item->>'plot_id', '') is not null
    ) into has_verified_item;
  end if;

  if not has_verified_item then
    raise exception 'The selected property could not be verified against the purchased order';
  end if;

  return new;
end;
$$;

create trigger trg_validate_client_allocation_order
before insert or update of user_id, order_id, property_id
on public.client_allocations
for each row execute function public.validate_client_allocation_order();
