\set ON_ERROR_STOP on
create role anon nologin;
create role authenticated nologin;
create schema auth;
create schema cron;
create table auth.users (id uuid primary key);
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;
create table public.profiles (id uuid primary key references auth.users(id));
create function public.is_global_admin(p_user uuid) returns boolean language sql stable as $$ select false $$;
create function public.admin_has_permission(p_permission text) returns boolean language sql stable as $$ select true $$;

create table public.admin_activity_logs (
  id uuid primary key default gen_random_uuid(),
  admin_id uuid references public.profiles(id),
  action_type text not null,
  action_description text not null,
  entity_type text,
  entity_id text,
  metadata jsonb,
  ip_address text,
  created_at timestamptz not null default now()
);
create table public.admin_emails (
  id uuid primary key default gen_random_uuid(),
  folder text not null default 'inbox',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table public.email_logs (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid,
  recipient_email text not null,
  recipient_name text,
  subject text not null,
  body text not null,
  status text not null default 'sent',
  sent_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);
create table public.contact_messages (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  email text not null,
  phone text,
  subject text,
  message text not null,
  created_at timestamptz default now(),
  responded boolean default false,
  responded_at timestamptz,
  responded_by uuid
);
create table public.crm_leads (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  email text,
  phone text,
  source text,
  status text,
  assigned_to uuid,
  priority text,
  estate_interest text,
  notes text,
  last_contacted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  estate_id uuid,
  listing_id uuid,
  conversion_value numeric,
  closed_at timestamptz,
  outcome_reason text,
  closing_notes text,
  order_id text,
  payment_id text
);
create table public.crm_follow_ups (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid references public.crm_leads(id),
  scheduled_at timestamptz not null,
  completed_at timestamptz,
  action_type text,
  notes text,
  created_at timestamptz not null default now(),
  cancelled_at timestamptz,
  completion_notes text
);
create table cron.job (
  jobid bigserial primary key,
  jobname text unique,
  schedule text,
  command text
);
create function cron.unschedule(p_jobid bigint) returns boolean language plpgsql as $$
begin delete from cron.job where jobid = p_jobid; return found; end $$;
create function cron.schedule(p_jobname text, p_schedule text, p_command text) returns bigint language plpgsql as $$
declare new_id bigint;
begin insert into cron.job(jobname,schedule,command) values(p_jobname,p_schedule,p_command) returning jobid into new_id; return new_id; end $$;
