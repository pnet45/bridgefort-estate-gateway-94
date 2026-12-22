-- Disposable fixture for the Gmail scheduled-sync Vault access migration.
-- Runs only in the isolated PostgreSQL CI service.
\set ON_ERROR_STOP on

create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;
create schema if not exists vault;
create table vault.test_secrets (
  name text primary key,
  decrypted_secret text not null
);
create or replace view vault.decrypted_secrets as
select name, decrypted_secret from vault.test_secrets;
insert into vault.test_secrets(name, decrypted_secret)
values
  ('gmail_sync_service_role_key', 'test-service-role-key'),
  ('inactive_account_reminders_cron_token', 'test-cron-token');

create table if not exists public.automation_secrets (
  secret_name text primary key,
  secret_hash text not null,
  is_active boolean not null default true
);
insert into public.automation_secrets(secret_name, secret_hash, is_active)
values ('inactive_account_reminders', encode(extensions.digest('test-cron-token', 'sha256'), 'hex'), true)
on conflict (secret_name) do update
set secret_hash = excluded.secret_hash, is_active = true;

create schema if not exists net;
create table net.test_http_requests (
  id bigint generated always as identity primary key,
  request_url text not null,
  request_body jsonb not null,
  request_headers jsonb not null
);
create or replace function net.http_post(
  url text,
  body jsonb default '{}'::jsonb,
  params jsonb default '{}'::jsonb,
  headers jsonb default '{}'::jsonb,
  timeout_milliseconds integer default 1000
)
returns bigint
language plpgsql
as $$
declare
  request_id bigint;
begin
  insert into net.test_http_requests(request_url, request_body, request_headers)
  values ($1, $2, $4)
  returning id into request_id;
  return request_id;
end;
$$;

create schema if not exists cron;
create table cron.job (
  jobid bigint generated always as identity primary key,
  jobname text not null,
  schedule text not null,
  command text not null,
  active boolean not null default true,
  username text not null
);
create or replace function cron.unschedule(job_id bigint)
returns boolean
language plpgsql
as $unschedule$
begin
  delete from cron.job where jobid = job_id;
  return found;
end;
$unschedule$;
create or replace function cron.schedule(job_name text, schedule text, command text)
returns bigint
language plpgsql
as $$
declare
  scheduled_job_id bigint;
begin
  insert into cron.job(jobname, schedule, command, active, username)
  values (job_name, schedule, command, true, current_user)
  returning jobid into scheduled_job_id;
  return scheduled_job_id;
end;
$$;

-- Reuse the departmental mailbox fixture tables created earlier in this workflow.
alter table public.gmail_oauth_tokens add column if not exists email text;
truncate table public.gmail_oauth_tokens;
delete from public.admin_mailboxes;

insert into public.admin_mailboxes(id, user_id, mailbox_email, mailbox_provider, status, provider_account_id)
values
  ('30000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000008', 'dpo@bridgeforthomes.com', 'gmail', 'active', 'info.bridgeforthomes@gmail.com'),
  ('30000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000008', 'inactive@bridgeforthomes.com', 'gmail', 'inactive', 'inactive@bridgeforthomes.com'),
  ('30000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000008', 'unlinked@bridgeforthomes.com', 'gmail', 'active', null),
  ('30000000-0000-0000-0000-000000000004', '10000000-0000-0000-0000-000000000008', 'resend@bridgeforthomes.com', 'resend', 'active', 'resend@bridgeforthomes.com'),
  ('30000000-0000-0000-0000-000000000005', '10000000-0000-0000-0000-000000000008', 'shared@bridgeforthomes.com', 'gmail', 'active', 'primary@gmail.com; secondary@gmail.com');

insert into public.gmail_oauth_tokens(mailbox_id, email, is_active, google_account_email)
values
  ('30000000-0000-0000-0000-000000000001', 'dpo@bridgeforthomes.com', true, 'info.bridgeforthomes@gmail.com'),
  ('30000000-0000-0000-0000-000000000002', 'inactive@bridgeforthomes.com', true, 'inactive@bridgeforthomes.com'),
  ('30000000-0000-0000-0000-000000000003', 'unlinked@bridgeforthomes.com', true, 'unlinked@bridgeforthomes.com'),
  ('30000000-0000-0000-0000-000000000004', 'resend@bridgeforthomes.com', true, 'resend@bridgeforthomes.com'),
  ('30000000-0000-0000-0000-000000000005', 'shared@bridgeforthomes.com', true, 'primary@gmail.com'),
  ('30000000-0000-0000-0000-000000000005', 'shared@bridgeforthomes.com', true, 'secondary@gmail.com');
