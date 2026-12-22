-- Minimal disposable Supabase-compatible fixture for estate plot register migration tests.
\set ON_ERROR_STOP on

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
