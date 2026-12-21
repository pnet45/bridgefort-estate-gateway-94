\set ON_ERROR_STOP on
create extension if not exists pgcrypto;
create role authenticated;
create role anon;
create role service_role;
create schema auth;
create or replace function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;
create table auth.users (id uuid primary key, email text not null);
create table public.profiles (id uuid primary key, first_name text, last_name text);
create table public.admin_roles (user_id uuid not null, role_name text not null, expires_at timestamptz);
create table public.crm_leads (
  id uuid primary key default gen_random_uuid(),
  name text,
  email text,
  phone text,
  source text,
  status text not null default 'new',
  assigned_to uuid,
  estate_interest text,
  priority text not null default 'medium',
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table public.email_delivery_events (
  id uuid primary key default gen_random_uuid(),
  event_key text not null unique,
  recipient_email text not null,
  recipient_user_id uuid,
  recipient_name text,
  subject text,
  provider text,
  sender_email text,
  sender_name text,
  template_key text,
  source_function text,
  source_reference text,
  status text,
  attempt_count integer,
  retryable boolean,
  payload jsonb,
  metadata jsonb,
  queued_at timestamptz,
  updated_at timestamptz,
  sent_at timestamptz,
  provider_message_id text,
  error_message text,
  last_provider_event_type text
);

\ir ../migrations/20261220141227_crm_auto_assignment_and_notifications.sql

insert into auth.users(id,email) values
 ('00000000-0000-0000-0000-000000000001','admin.one@bridgeforthomes.com'),
 ('00000000-0000-0000-0000-000000000002','admin.two@bridgeforthomes.com'),
 ('00000000-0000-0000-0000-000000000003','global.admin@bridgeforthomes.com'),
 ('00000000-0000-0000-0000-000000000004','admin.dir@bridgeforthomes.com'),
 ('00000000-0000-0000-0000-000000000005','manager@bridgeforthomes.com');
insert into public.profiles(id,first_name,last_name) values
 ('00000000-0000-0000-0000-000000000001','Admin','One'),
 ('00000000-0000-0000-0000-000000000002','Admin','Two'),
 ('00000000-0000-0000-0000-000000000003','Global','Admin'),
 ('00000000-0000-0000-0000-000000000004','Admin','Directory'),
 ('00000000-0000-0000-0000-000000000005','Team','Manager');
insert into public.admin_roles(user_id,role_name) values
 ('00000000-0000-0000-0000-000000000001','admin_sales'),
 ('00000000-0000-0000-0000-000000000002','admin_it'),
 ('00000000-0000-0000-0000-000000000003','super_admin'),
 ('00000000-0000-0000-0000-000000000004','admin_dir'),
 ('00000000-0000-0000-0000-000000000005','manager');

-- New leads are distributed by current open workload and each gets a queued
-- email to the assigned administrator.
insert into public.crm_leads(name,email,source) values
 ('Lead One','lead.one@example.com','website'),
 ('Lead Two','lead.two@example.com','website');
do $$
declare n integer;
begin
  select count(*) into n from public.crm_leads where assigned_to is not null;
  if n <> 2 then raise exception 'Expected both new leads to be assigned, got %', n; end if;
  select count(*) into n from public.email_delivery_events where template_key='crm_lead_assignment' and status='queued';
  if n <> 2 then raise exception 'Expected two queued assignment emails, got %', n; end if;
end $$;

-- An explicitly assigned lead is never reassigned by the insert trigger.
insert into public.crm_leads(name,assigned_to) values
 ('Manually assigned lead','00000000-0000-0000-0000-000000000002');
do $$
declare n integer;
begin
  select count(*) into n from public.crm_leads
    where name='Manually assigned lead' and assigned_to='00000000-0000-0000-0000-000000000002';
  if n <> 1 then raise exception 'Explicit assignment was changed'; end if;
end $$;

-- Simulate historical unassigned rows, then exercise the explicit
-- Global Admin-only backfill RPC. No existing assignment is overwritten.
alter table public.crm_leads disable trigger crm_auto_assign_new_lead;
insert into public.crm_leads(name) values ('Historical Lead A'),('Historical Lead B');
alter table public.crm_leads enable trigger crm_auto_assign_new_lead;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000003',false);
do $$
declare result jsonb; n integer;
begin
  result := public.auto_assign_unassigned_crm_leads();
  if (result->>'assigned_count')::integer <> 2 then
    raise exception 'Expected two historical leads assigned, got %', result;
  end if;
  select count(*) into n from public.crm_leads where name like 'Historical Lead %' and assigned_to is not null;
  if n <> 2 then raise exception 'Historical unassigned leads were not all assigned'; end if;
  select count(*) into n from public.email_delivery_events where template_key='crm_lead_assignment' and status='queued';
  if n <> 5 then raise exception 'Expected five queued assignment emails total (including the manually assigned new lead), got %', n; end if;
end $$;

-- Admin-Dir and manager are also Global Admins and may run the same
-- explicit backfill RPC. Each test adds isolated historical rows.
alter table public.crm_leads disable trigger crm_auto_assign_new_lead;
insert into public.crm_leads(name) values ('Admin-Dir Historical A'),('Admin-Dir Historical B');
alter table public.crm_leads enable trigger crm_auto_assign_new_lead;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000004',false);
do $crmtest$
declare result jsonb; n integer;
begin
  result := public.auto_assign_unassigned_crm_leads();
  if (result->>'assigned_count')::integer <> 2 then
    raise exception 'Admin-Dir should be authorized for Global Admin backfill, got %', result;
  end if;
  select count(*) into n from public.crm_leads where name like 'Admin-Dir Historical %' and assigned_to is not null;
  if n <> 2 then raise exception 'Admin-Dir backfill did not assign both rows'; end if;
end $crmtest$;

alter table public.crm_leads disable trigger crm_auto_assign_new_lead;
insert into public.crm_leads(name) values ('Manager Historical A'),('Manager Historical B');
alter table public.crm_leads enable trigger crm_auto_assign_new_lead;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000005',false);
do $crmtest$
declare result jsonb; n integer;
begin
  result := public.auto_assign_unassigned_crm_leads();
  if (result->>'assigned_count')::integer <> 2 then
    raise exception 'Manager should be authorized for Global Admin backfill, got %', result;
  end if;
  select count(*) into n from public.crm_leads where name like 'Manager Historical %' and assigned_to is not null;
  if n <> 2 then raise exception 'Manager backfill did not assign both rows'; end if;
end $crmtest$;

select 'CRM auto-assignment migration and behaviour tests passed' as result;
