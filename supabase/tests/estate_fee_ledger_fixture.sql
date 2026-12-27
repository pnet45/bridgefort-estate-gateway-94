-- Disposable PostgreSQL fixture for estate fee ledger migration/behavior tests.
-- This file is used only by the isolated GitHub Actions PostgreSQL service.
\set ON_ERROR_STOP on

do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role nologin bypassrls; end if;
end;
$$;

create schema auth;
create schema storage;
create table auth.users (id uuid primary key);
create or replace function auth.uid()
returns uuid
language sql
stable
as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;
grant usage on schema auth to anon, authenticated, service_role;
grant execute on function auth.uid() to anon, authenticated, service_role;

create table storage.objects (
  id uuid primary key default gen_random_uuid(),
  bucket_id text not null,
  name text not null,
  unique(bucket_id, name)
);
alter table storage.objects enable row level security;
create or replace function storage.foldername(name text)
returns text[]
language sql
immutable
as $$
  select string_to_array(regexp_replace(name, '/[^/]*$', ''), '/')
$$;
grant usage on schema storage to anon, authenticated, service_role;
grant execute on function storage.foldername(text) to anon, authenticated, service_role;

create or replace function public.user_has_permission(_user_id uuid, _permission_key text)
returns boolean
language sql
stable
as $$ select false $$;
create or replace function public.is_global_admin(_user_id uuid)
returns boolean
language sql
stable
as $$ select _user_id = '00000000-0000-0000-0000-000000000099'::uuid $$;
grant execute on function public.user_has_permission(uuid,text) to anon, authenticated, service_role;
grant execute on function public.is_global_admin(uuid) to anon, authenticated, service_role;

create table public.estate (
  id uuid primary key,
  name text not null
);
create table public.orders (
  id uuid primary key,
  user_id uuid not null references auth.users(id),
  customer_email text not null,
  customer_name text not null,
  total_amount numeric not null,
  payment_reference text not null,
  payment_status text not null,
  items jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  amount_paid numeric not null default 0
);
create table public.estate_subscriptions (
  id uuid primary key,
  estate_id uuid references public.estate(id),
  estate_name text not null,
  user_id uuid references auth.users(id),
  order_id uuid references public.orders(id),
  created_at timestamptz not null default now()
);
create table public.estate_other_payments (
  id uuid primary key default gen_random_uuid(),
  estate_id uuid not null references public.estate(id),
  payment_name text not null,
  amount numeric not null,
  description text,
  is_active boolean default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.estate_other_payments enable row level security;

grant usage on schema public to anon, authenticated, service_role;
grant select on public.estate, public.orders, public.estate_subscriptions, public.estate_other_payments to anon, authenticated, service_role;
grant insert, update, delete on public.estate_other_payments to authenticated;

insert into auth.users(id) values
  ('00000000-0000-0000-0000-000000000001'),
  ('00000000-0000-0000-0000-000000000002'),
  ('00000000-0000-0000-0000-000000000099');

insert into public.estate(id,name) values
  ('00000000-0000-0000-0000-000000000010','Test Estate');

insert into public.orders(id,user_id,customer_email,customer_name,total_amount,payment_reference,payment_status,items,amount_paid)
values
  ('00000000-0000-0000-0000-000000000011','00000000-0000-0000-0000-000000000001','client1@example.test','Client One',1000000,'ORDER-CLIENT-1','paid','[{"property_name":"Test Estate","quantity":3,"plot_id":"A-01"}]'::jsonb,1000000),
  ('00000000-0000-0000-0000-000000000012','00000000-0000-0000-0000-000000000002','client2@example.test','Client Two',1000000,'ORDER-CLIENT-2','paid','[{"property_name":"Test Estate","quantity":1,"plot_id":"A-02"}]'::jsonb,1000000);

insert into public.estate_subscriptions(id,estate_id,estate_name,user_id,order_id)
values
  ('00000000-0000-0000-0000-000000000021','00000000-0000-0000-0000-000000000010','Test Estate','00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000011'),
  ('00000000-0000-0000-0000-000000000022','00000000-0000-0000-0000-000000000010','Test Estate','00000000-0000-0000-0000-000000000002','00000000-0000-0000-0000-000000000012');

insert into public.estate_other_payments(id,estate_id,payment_name,amount,is_active)
values
  ('00000000-0000-0000-0000-000000000013','00000000-0000-0000-0000-000000000010','Development Levy',1000,true),
  ('00000000-0000-0000-0000-000000000014','00000000-0000-0000-0000-000000000010','Registered Survey',125000,true),
  ('00000000-0000-0000-0000-000000000015','00000000-0000-0000-0000-000000000010','Seal and Registered Deed of Assignment',250000,true);

-- Minimal CRM campaign table used to verify the email automation migration.
create table public.crm_automation_campaigns (
  id uuid primary key default gen_random_uuid(),
  campaign_key text not null unique,
  name text not null,
  description text,
  category text not null default 'engagement',
  enabled boolean not null default false,
  schedule_time time not null default '08:00',
  timezone text not null default 'Africa/Lagos',
  cooldown_days integer not null default 365 check (cooldown_days >= 1),
  threshold_value integer,
  subject text not null,
  body text not null,
  audience_rules jsonb not null default '{}'::jsonb,
  last_run_at timestamptz,
  last_run_status text,
  last_run_count integer not null default 0,
  updated_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
