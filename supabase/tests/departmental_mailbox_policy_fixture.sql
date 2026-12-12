-- Disposable PostgreSQL fixture for departmental mailbox policy migration tests.
-- Runs only in GitHub Actions' ephemeral PostgreSQL service; never against production.
\set ON_ERROR_STOP on

do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role nologin; end if;
end $$;

create schema if not exists auth;
create table if not exists auth.users (id uuid primary key);
insert into auth.users(id) values
  ('10000000-0000-0000-0000-000000000001'),
  ('10000000-0000-0000-0000-000000000002'),
  ('10000000-0000-0000-0000-000000000003'),
  ('10000000-0000-0000-0000-000000000004'),
  ('10000000-0000-0000-0000-000000000005'),
  ('10000000-0000-0000-0000-000000000006'),
  ('10000000-0000-0000-0000-000000000007'),
  ('10000000-0000-0000-0000-000000000008'),
  ('10000000-0000-0000-0000-000000000009'),
  ('10000000-0000-0000-0000-000000000010'),
  ('10000000-0000-0000-0000-000000000011')
on conflict do nothing;
create or replace function auth.uid()
returns uuid language sql stable
as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
create or replace function auth.role()
returns text language sql stable
as $$ select nullif(current_setting('request.jwt.claim.role', true), '') $$;

create table public.global_admin_test_users (user_id uuid primary key);
create table public.admin_permission_test_users (user_id uuid, permission text);
create or replace function public.is_global_admin(_user_id uuid)
returns boolean language sql stable security definer set search_path=public
as $$ select exists (select 1 from public.global_admin_test_users where user_id = _user_id) $$;
create or replace function public.user_has_permission(_user_id uuid, _permission text)
returns boolean language sql stable security definer set search_path=public
as $$ select exists (select 1 from public.admin_permission_test_users where user_id = _user_id and permission = _permission) $$;

create table public.admin_roles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  role_name text not null,
  expires_at timestamptz
);
create table public.role_default_mailboxes (
  role_name text not null,
  mailbox_email text not null,
  mailbox_provider text not null default 'gmail'
);
create table public.admin_mailboxes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  mailbox_email text not null,
  mailbox_provider text not null default 'gmail',
  status text not null default 'active',
  provider_account_id text,
  updated_at timestamptz not null default now()
);
create table public.gmail_oauth_tokens (
  mailbox_id uuid not null,
  is_active boolean not null default false,
  google_account_email text not null
);

alter table public.admin_mailboxes enable row level security;
create policy admin_mailboxes_update_authorized on public.admin_mailboxes
for update to authenticated using (true) with check (true);

insert into public.role_default_mailboxes(role_name, mailbox_email, mailbox_provider) values
  ('admin_acct','account@bridgeforthomes.com','gmail'),
  ('admin_acct','sales@bridgeforthomes.com','gmail'),
  ('admin_it','it@bridgeforthomes.com','gmail');

insert into public.admin_roles(user_id, role_name) values
  ('10000000-0000-0000-0000-000000000001','admin_acct'),
  ('10000000-0000-0000-0000-000000000002','admin_acct'),
  ('10000000-0000-0000-0000-000000000003','admin_acct'),
  ('10000000-0000-0000-0000-000000000004','admin_it'),
  ('10000000-0000-0000-0000-000000000006','admin'),
  ('10000000-0000-0000-0000-000000000007','admin_dir'),
  ('10000000-0000-0000-0000-000000000009','admin_adm');

insert into public.global_admin_test_users(user_id)
values ('10000000-0000-0000-0000-000000000005');

-- Simulate an existing legacy assignment that predates the new trigger.
insert into public.admin_mailboxes(user_id, mailbox_email, mailbox_provider)
values ('10000000-0000-0000-0000-000000000003','dpo@bridgeforthomes.com','gmail'),
  ('10000000-0000-0000-0000-000000000004','info@bridgeforthomes.com','gmail'),
  ('10000000-0000-0000-0000-000000000004','qc@bridgeforthomes.com','gmail'),
  ('10000000-0000-0000-0000-000000000009','dpo@bridgeforthomes.com','gmail');
