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

-- Minimal allocation table used by the follow-on plot-link migration tests.
create table public.client_allocations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id),
  estate_id uuid references public.estate(id),
  order_id uuid,
  plot_id text,
  estate_name_snapshot text not null,
  allocation_status text not null default 'pending'
    check (allocation_status in ('pending','allocated','possession_ready','possessed','cancelled')),
  updated_by uuid references auth.users(id),
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
