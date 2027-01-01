-- Isolated PostgreSQL fixture and behavioural checks for BMC migrations.
-- Runs only in the disposable GitHub Actions Postgres service; never against production.

create role anon nologin;
create role authenticated nologin;
create role service_role nologin;
create schema auth;
create schema extensions;
create schema storage;
create table storage.objects (
  id uuid primary key default gen_random_uuid(),
  bucket_id text not null,
  name text not null
);
grant usage on schema storage to authenticated;
grant select on storage.objects to authenticated;
create extension if not exists pgcrypto with schema extensions;

create table auth.users (
  id uuid primary key default gen_random_uuid(),
  email text,
  raw_user_meta_data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create or replace function auth.uid()
returns uuid
language sql stable
as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;
grant usage on schema auth, extensions to anon, authenticated;
grant execute on function auth.uid() to anon, authenticated;

create or replace function public.user_has_permission(_user_id uuid, _permission_key text)
returns boolean language sql stable
as $$
  select current_setting('test.permission', true) in (_permission_key, 'admin:all')
$$;
create or replace function public.is_global_admin(_user_id uuid)
returns boolean language sql stable
as $$ select false $$;
create or replace function public.has_role(_user_id uuid, _role text)
returns boolean language sql stable
as $$ select false $$;

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  first_name text,
  last_name text,
  spouse_name text,
  created_at timestamptz default now(),
  updated_at timestamptz default now(),
  is_pbo boolean default false,
  pbo_referral_code text,
  wallet_balance numeric default 0,
  total_commissions numeric default 0,
  current_package text,
  current_rank text,
  total_personal_volume numeric default 0,
  is_active boolean default false,
  date_of_birth date,
  gender text,
  nationality text,
  phone_number text,
  current_residence text,
  address text,
  id_type text,
  id_number text,
  id_country_of_issue text,
  id_date_of_issue date,
  id_expiry date,
  id_issuing_authority text,
  kyc_docs jsonb default '{}'::jsonb,
  kyc_status text
);
-- Minimal composite row type referenced by the central BMC KYC withdrawal guard.
create table public.withdrawal_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id),
  amount numeric,
  status text,
  created_at timestamptz default now()
);

create schema private;
create or replace function private.submit_withdrawal_request(
  p_user_id uuid,
  p_amount numeric,
  p_bank_name text,
  p_account_number text,
  p_account_name text
)
returns public.withdrawal_requests
language plpgsql
as $stub$
begin
  return null;
end;
$stub$;

create table public.users (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  role text
);

create table public.permissions (
  id uuid primary key default gen_random_uuid(),
  key text not null unique,
  label text not null,
  category text not null,
  description text,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);
create table public.role_permissions (
  id uuid primary key default gen_random_uuid(),
  role text not null,
  permission_key text not null,
  is_enabled boolean default true,
  created_at timestamptz default now(),
  updated_at timestamptz default now(),
  unique (role, permission_key)
);

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public
as $$
begin
  insert into public.profiles(id, first_name, last_name)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'first_name',''), coalesce(new.raw_user_meta_data ->> 'last_name',''))
  on conflict (id) do nothing;
  insert into public.users(id, email, role)
  values (new.id, new.email, 'user')
  on conflict (id) do nothing;
  return new;
end;
$$;
create trigger on_auth_user_created
  after insert on auth.users for each row execute function public.handle_new_user();

create or replace function public.protect_profile_financial_fields()
returns trigger language plpgsql as $$ begin return new; end $$;
create trigger protect_profile_financial_fields
  before update on public.profiles for each row execute function public.protect_profile_financial_fields();

alter table public.profiles enable row level security;
grant select, update on public.profiles to authenticated;
create policy "test users update own profile" on public.profiles
  for update to authenticated using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

create table public.travel_bookings (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  email text not null,
  phone text not null,
  departure_date date not null,
  return_date date not null,
  travelers integer not null,
  package text not null,
  destination text,
  notes text,
  status text not null,
  customer_id uuid,
  crm_lead_id uuid,
  service_journey_id uuid,
  assigned_to uuid,
  confirmation_token text,
  status_note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.orders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id),
  customer_email text not null,
  customer_name text not null,
  total_amount numeric not null,
  payment_reference text not null,
  payment_status text not null,
  items jsonb not null,
  amount_paid numeric not null default 0,
  balance numeric not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Minimal payment approval/event schema used by the BMC commission migration.
create table public.payment_gateway_events (
  id uuid primary key default gen_random_uuid(),
  gateway text not null,
  reference text not null,
  order_id uuid references public.orders(id),
  user_id uuid not null references auth.users(id),
  amount numeric not null,
  currency text not null,
  status text not null,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  unique (gateway, reference)
);

create table public.payment_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id),
  type text not null,
  amount numeric not null,
  reference text,
  related_payment_id uuid,
  description text,
  status text not null,
  admin_notes text,
  processed_by uuid,
  processed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  order_id uuid references public.orders(id),
  receipt_path text,
  transfer_date date,
  transfer_reference text
);

-- The live resolver is exercised elsewhere; the BMC trigger uses direct
-- order_id / gateway-event links first and needs this compatible fallback.
create or replace function public.resolve_payment_order(_payment_request_id uuid)
returns public.orders
language sql stable
as $resolver$
  select null::public.orders
$resolver$;


grant usage on schema public to anon, authenticated;
grant execute on function public.user_has_permission(uuid,text) to anon, authenticated;

-- The migration files are applied by the workflow after this fixture is loaded.


-- Minimal legacy BH-Realtors property commission fixture for the campaign schedule migration.
alter table public.profiles add column referred_by_id uuid references public.profiles(id);

create table public.bh_property_sales (
  id uuid primary key default gen_random_uuid(),
  buyer_id uuid not null,
  order_id uuid not null references public.orders(id),
  property_id text not null,
  plot_id text,
  property_price numeric not null,
  unique (buyer_id, property_id, plot_id)
);
create unique index bh_property_sales_no_plot_test_uidx
  on public.bh_property_sales(buyer_id, property_id) where plot_id is null;

create table public.mlm_commissions (
  id uuid primary key default gen_random_uuid(),
  source_purchase_id uuid,
  source_order_id uuid,
  source_property_sale_id uuid,
  commission_source text not null,
  beneficiary_id uuid not null,
  sponsor_level integer not null,
  commission_rate numeric not null,
  commission_amount numeric not null,
  status text not null,
  description text
);
create unique index mlm_commissions_property_sale_test_uidx
  on public.mlm_commissions(source_property_sale_id, beneficiary_id, sponsor_level);

create or replace function public.bhrealtor_package_rank(_package text)
returns integer language sql immutable
as $bhlegacy$
  select case _package when 'associate' then 1 when 'gold' then 2 when 'classic_gold' then 3 else 0 end
$bhlegacy$;

-- Seed an existing BH-Realtors identity, referral relationship, sale and commission
-- BEFORE BMC migrations run. The post-migration assertions verify these stay intact.
insert into auth.users(id,email,raw_user_meta_data) values
  ('99999999-9999-4999-8999-999999999991','legacy-bh-sponsor@example.test','{}'::jsonb),
  ('99999999-9999-4999-8999-999999999992','legacy-bh-buyer@example.test','{}'::jsonb),
  ('99999999-9999-4999-8999-999999999996','legacy-bh-land-buyer@example.test',jsonb_build_object('first_name','Legacy','last_name','Land Buyer')),
  ('99999999-9999-4999-8999-999999999997','legacy-bh-house-buyer@example.test',jsonb_build_object('first_name','Legacy','last_name','House Buyer'));

update public.profiles
set first_name='Legacy', last_name='Sponsor', is_pbo=true,
    pbo_referral_code='BH-LEGACY-SPONSOR', wallet_balance=2500,
    total_commissions=7500, current_package='gold', current_rank='gold', is_active=true
where id='99999999-9999-4999-8999-999999999991';

update public.profiles
set first_name='Legacy', last_name='Buyer', is_pbo=true,
    pbo_referral_code='BH-LEGACY-BUYER',
    referred_by_id='99999999-9999-4999-8999-999999999991',
    wallet_balance=500, total_commissions=1200,
    current_package='associate', current_rank='associate', is_active=true
where id='99999999-9999-4999-8999-999999999992';

-- Two pre-existing legacy BH buyers for future land/house commission regression tests.
update public.profiles
set referred_by_id='99999999-9999-4999-8999-999999999991'
where id in (
  '99999999-9999-4999-8999-999999999996',
  '99999999-9999-4999-8999-999999999997'
);

insert into public.orders
  (id,user_id,customer_email,customer_name,total_amount,payment_reference,payment_status,items)
values
  ('99999999-9999-4999-8999-999999999993','99999999-9999-4999-8999-999999999992',
   'legacy-bh-buyer@example.test','Legacy BH Buyer',250000,'LEGACY-BH-ORDER-001','paid',
   jsonb_build_array(jsonb_build_object('property_type','Land','property_id','LEGACY-ESTATE','plot_id','LEGACY-PLOT-01','price',250000)));

insert into public.bh_property_sales
  (id,buyer_id,order_id,property_id,plot_id,property_price)
values
  ('99999999-9999-4999-8999-999999999994','99999999-9999-4999-8999-999999999992',
   '99999999-9999-4999-8999-999999999993','LEGACY-ESTATE','LEGACY-PLOT-01',250000);

insert into public.mlm_commissions
  (id,source_order_id,source_property_sale_id,commission_source,beneficiary_id,
   sponsor_level,commission_rate,commission_amount,status,description)
values
  ('99999999-9999-4999-8999-999999999995','99999999-9999-4999-8999-999999999993',
   '99999999-9999-4999-8999-999999999994','property_sale',
   '99999999-9999-4999-8999-999999999991',1,10,25000,'paid','Legacy BH commission fixture');
