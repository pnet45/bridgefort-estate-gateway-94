-- Disposable PostgreSQL fixture for private Gmail ownership / sharing tests.
-- This fixture is used only by GitHub Actions and never touches production.
\set ON_ERROR_STOP on

do $$
begin
  if not exists (select 1 from pg_roles where rolname='anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname='authenticated') then create role authenticated nologin; end if;
  if not exists (select 1 from pg_roles where rolname='service_role') then create role service_role nologin; end if;
end $$;

create schema if not exists vault;
create table vault.test_secrets(name text primary key, decrypted_secret text not null);
insert into vault.test_secrets(name,decrypted_secret) values
 ('gmail_sync_service_role_key','test-service-role-key'),
 ('gmail_sync_gateway_api_key','test-gateway-api-key');
create or replace view vault.decrypted_secrets as select name,decrypted_secret from vault.test_secrets;

create schema if not exists net;
create table net.test_http_requests(
  id bigserial primary key,
  request_url text not null,
  request_headers jsonb not null,
  request_body jsonb not null
);
create or replace function net.http_post(url text, headers jsonb, body jsonb)
returns bigint
language plpgsql
as $http$
declare v_id bigint;
begin
  insert into net.test_http_requests(request_url,request_headers,request_body)
  values(url,headers,body) returning id into v_id;
  return v_id;
end;
$http$;

create schema if not exists auth;
create table auth.users (id uuid primary key, email text unique not null);
insert into auth.users(id,email) values
 ('10000000-0000-0000-0000-000000000001','owner@bridgeforthomes.com'),
 ('10000000-0000-0000-0000-000000000002','recipient@bridgeforthomes.com'),
 ('10000000-0000-0000-0000-000000000003','other-admin@bridgeforthomes.com'),
 ('10000000-0000-0000-0000-000000000005','global@bridgeforthomes.com')
on conflict do nothing;

create or replace function auth.uid()
returns uuid language sql stable
as $auth$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $auth$;
create or replace function auth.role()
returns text language sql stable
as $auth$ select nullif(current_setting('request.jwt.claim.role', true), '') $auth$;

create table public.global_admin_test_users(user_id uuid primary key);
insert into public.global_admin_test_users values ('10000000-0000-0000-0000-000000000005');
create table public.admin_permission_test_users(user_id uuid, permission text);
create or replace function public.is_global_admin(_user_id uuid)
returns boolean language sql stable security definer set search_path=public
as $$ select exists(select 1 from public.global_admin_test_users where user_id=_user_id) $$;
create or replace function public.user_has_permission(_user_id uuid,_permission text)
returns boolean language sql stable security definer set search_path=public
as $$ select exists(select 1 from public.admin_permission_test_users where user_id=_user_id and permission=_permission) $$;
create or replace function public.admin_has_permission(_permission text)
returns boolean language sql stable security definer set search_path=public
as $$ select public.user_has_permission(auth.uid(),_permission) $$;

create table public.admin_roles(user_id uuid not null, role_name text not null, expires_at timestamptz);
insert into public.admin_roles values
 ('10000000-0000-0000-0000-000000000001','admin',null),
 ('10000000-0000-0000-0000-000000000002','admin',null),
 ('10000000-0000-0000-0000-000000000003','admin',null),
 ('10000000-0000-0000-0000-000000000005','admin',null);
create or replace function public.has_role(_user_id uuid,_role text)
returns boolean language sql stable security definer set search_path=public
as $$ select exists(select 1 from public.admin_roles where user_id=_user_id and role_name=_role) $$;

create table public.profiles(id uuid primary key, first_name text, last_name text);
insert into public.profiles values
 ('10000000-0000-0000-0000-000000000001','Owner','Admin'),
 ('10000000-0000-0000-0000-000000000002','Recipient','Admin'),
 ('10000000-0000-0000-0000-000000000003','Other','Admin'),
 ('10000000-0000-0000-0000-000000000005','Global','Admin');

create table public.admin_mailboxes(
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null,
 mailbox_email text not null,
 mailbox_provider text not null,
 provider_account_id text,
 status text not null default 'active'
);
create table public.gmail_oauth_state(
 state text primary key,
 requested_by uuid,
 mailbox_email text,
 created_at timestamptz not null default now(),
 used boolean not null default false
);

grant select, insert, update, delete on public.admin_mailboxes to authenticated;

insert into public.admin_mailboxes(user_id,mailbox_email,mailbox_provider,provider_account_id,status) values
 ('10000000-0000-0000-0000-000000000001','account@bridgeforthomes.com','gmail','account.personal@gmail.com','active'),
 ('10000000-0000-0000-0000-000000000001','account@bridgeforthomes.com','gmail','account.personal@gmail.com','active'),
 ('10000000-0000-0000-0000-000000000002','sales@bridgeforthomes.com','gmail','sales.project@gmail.com','active'),
 ('10000000-0000-0000-0000-000000000001','shared@bridgeforthomes.com','gmail','owner.shared@gmail.com','active'),
 ('10000000-0000-0000-0000-000000000003','shared@bridgeforthomes.com','gmail','other.shared@gmail.com','active'),
 ('10000000-0000-0000-0000-000000000003','inactive@bridgeforthomes.com','gmail','inactive.identity@gmail.com','inactive'),
 ('10000000-0000-0000-0000-000000000001','account@bridgeforthomes.com','resend',null,'active');

create table public.gmail_oauth_tokens(
 id uuid primary key default gen_random_uuid(),
 email text not null,
 mailbox_id uuid references public.admin_mailboxes(id) on delete cascade,
 google_account_email text,
 is_active boolean not null default true,
 connected_by uuid,
 updated_at timestamptz not null default now()
);
insert into public.gmail_oauth_tokens(email,mailbox_id,google_account_email,is_active,connected_by)
select mailbox_email,id,provider_account_id,true,user_id
from public.admin_mailboxes where mailbox_provider='gmail';

alter table public.gmail_oauth_tokens enable row level security;
create policy super_admin_all_select on public.gmail_oauth_tokens for select to authenticated using (public.is_global_admin(auth.uid()));
create policy super_admin_all_insert on public.gmail_oauth_tokens for insert to authenticated with check (public.is_global_admin(auth.uid()));
create policy super_admin_all_update on public.gmail_oauth_tokens for update to authenticated using (public.is_global_admin(auth.uid())) with check (public.is_global_admin(auth.uid()));
create policy super_admin_all_delete on public.gmail_oauth_tokens for delete to authenticated using (public.is_global_admin(auth.uid()));
grant select,insert,update,delete on public.gmail_oauth_tokens to authenticated;

create or replace function public.user_mailbox_access(_user_id uuid,_mailbox_email text,_provider text default 'gmail')
returns boolean language sql stable security definer set search_path=public
as $mailbox$
 select public.is_global_admin(auth.uid()) or exists(
   select 1 from public.admin_mailboxes m
   where m.user_id=_user_id and lower(m.mailbox_email)=lower(_mailbox_email)
     and lower(m.mailbox_provider)=lower(coalesce(_provider,'gmail')) and m.status='active'
 )
$mailbox$;

create or replace function public.can_manage_mailboxes(_user_id uuid)
returns boolean language sql stable security definer set search_path=public
as $perm$ select public.is_global_admin(_user_id) or public.user_has_permission(_user_id,'admin:assign_email') $perm$;

create table public.email_message_assignments(
 id uuid primary key default gen_random_uuid(),
 mailbox_email text not null,
 message_source text not null,
 message_id text not null,
 assigned_to uuid,
 assigned_by uuid,
 status text not null default 'Open',
 assigned_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create table public.email_message_assignment_history(
 id uuid primary key default gen_random_uuid(),
 assignment_id uuid not null,
 mailbox_email text not null,
 message_source text not null,
 message_id text not null,
 action text not null,
 previous_assignee uuid,
 new_assignee uuid,
 previous_status text,
 new_status text,
 changed_by uuid,
 changed_at timestamptz not null default now()
);
alter table public.email_message_assignments enable row level security;
alter table public.email_message_assignment_history enable row level security;
grant select on public.email_message_assignments, public.email_message_assignment_history to authenticated;
create policy email_assignments_read_authorized on public.email_message_assignments
for select to authenticated using (
 (public.is_global_admin(auth.uid()) or public.can_manage_mailboxes(auth.uid())
  or public.user_has_permission(auth.uid(),'admin:assign_email') or assigned_to=auth.uid())
 and (public.user_mailbox_access(auth.uid(),mailbox_email,'resend')
  or public.user_mailbox_access(auth.uid(),mailbox_email,'gmail'))
);
create policy email_assignment_history_read_authorized on public.email_message_assignment_history
for select to authenticated using (
 (public.is_global_admin(auth.uid()) or public.can_manage_mailboxes(auth.uid())
  or public.user_has_permission(auth.uid(),'admin:assign_email') or changed_by=auth.uid()
  or exists(select 1 from public.email_message_assignments a where a.id=assignment_id and a.assigned_to=auth.uid()))
 and (public.user_mailbox_access(auth.uid(),mailbox_email,'resend')
  or public.user_mailbox_access(auth.uid(),mailbox_email,'gmail'))
);

create table public.admin_emails(
 id uuid primary key default gen_random_uuid(),
 sender_id uuid,
 from_email text not null,
 from_name text,
 to_email text not null,
 to_name text,
 subject text not null default '',
 body text not null default '',
 html text,
 folder text not null default 'inbox',
 is_read boolean not null default false,
 is_starred boolean not null default false,
 parent_id uuid,
 source text not null,
 external_ref text,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 attachments jsonb,
 account_email text,
 trashed_at timestamptz
);
create unique index admin_emails_source_external_ref_key on public.admin_emails(source,external_ref);
alter table public.admin_emails enable row level security;
grant select,insert,update,delete on public.admin_emails to authenticated;
create policy global_admin_all_select on public.admin_emails for select to authenticated using (
 public.is_global_admin(auth.uid()) or public.user_mailbox_access(auth.uid(),to_email,'gmail') or public.user_mailbox_access(auth.uid(),from_email,'gmail')
);
create policy global_admin_all_insert on public.admin_emails for insert to authenticated with check (
 public.is_global_admin(auth.uid()) or public.user_mailbox_access(auth.uid(),to_email,'gmail') or public.user_mailbox_access(auth.uid(),from_email,'gmail')
);
create policy global_admin_all_update on public.admin_emails for update to authenticated using (
 public.is_global_admin(auth.uid()) or public.user_mailbox_access(auth.uid(),to_email,'gmail') or public.user_mailbox_access(auth.uid(),from_email,'gmail')
) with check (
 public.is_global_admin(auth.uid()) or public.user_mailbox_access(auth.uid(),to_email,'gmail') or public.user_mailbox_access(auth.uid(),from_email,'gmail')
);
create policy global_admin_all_delete on public.admin_emails for delete to authenticated using (
 public.is_global_admin(auth.uid()) or public.user_mailbox_access(auth.uid(),to_email,'gmail') or public.user_mailbox_access(auth.uid(),from_email,'gmail')
);

insert into public.admin_emails(id,source,from_email,to_email,subject,body,account_email,external_ref) values
 ('20000000-0000-0000-0000-000000000001','gmail','client@example.com','account@bridgeforthomes.com','Owner legacy Gmail','Private owner message','account@bridgeforthomes.com','legacy-owner-message'),
 ('20000000-0000-0000-0000-000000000002','gmail','client@example.com','shared@bridgeforthomes.com','Ambiguous legacy Gmail','Do not guess owner','shared@bridgeforthomes.com','legacy-ambiguous-message'),
 ('20000000-0000-0000-0000-000000000003','resend','client@example.com','account@bridgeforthomes.com','Shared company mail','Resend inbox message','account@bridgeforthomes.com','resend-company-message');

insert into public.email_message_assignments(id,mailbox_email,message_source,message_id,assigned_to,assigned_by,status)
values
 ('30000000-0000-0000-0000-000000000001','account@bridgeforthomes.com','gmail','20000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000005','Open'),
 ('30000000-0000-0000-0000-000000000002','account@bridgeforthomes.com','resend','20000000-0000-0000-0000-000000000003','10000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000005','Open');
insert into public.email_message_assignment_history(id,assignment_id,mailbox_email,message_source,message_id,action,changed_by)
values
 ('40000000-0000-0000-0000-000000000001','30000000-0000-0000-0000-000000000001','account@bridgeforthomes.com','gmail','20000000-0000-0000-0000-000000000001','assigned','10000000-0000-0000-0000-000000000005'),
 ('40000000-0000-0000-0000-000000000002','30000000-0000-0000-0000-000000000002','account@bridgeforthomes.com','resend','20000000-0000-0000-0000-000000000003','assigned','10000000-0000-0000-0000-000000000005');

create table public.email_delivery_events(
 id uuid primary key default gen_random_uuid(),
 event_key text not null unique,
 recipient_email text not null,
 recipient_user_id uuid,
 recipient_name text,
 subject text,
 provider text not null,
 sender_email text,
 sender_name text,
 template_key text,
 source_function text,
 source_reference text,
 status text not null default 'received',
 attempt_count integer not null default 1,
 provider_message_id text,
 error_message text,
 metadata jsonb not null default '{}'::jsonb,
 queued_at timestamptz not null default now(),
 sent_at timestamptz,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 retryable boolean not null default false,
 payload jsonb not null default '{}'::jsonb
);
alter table public.email_delivery_events enable row level security;
grant select,insert,update,delete on public.email_delivery_events to authenticated;
create policy email_delivery_events_mailbox_read_authorized on public.email_delivery_events
for select to authenticated using (
 public.is_global_admin(auth.uid()) or
 (public.admin_has_permission('admin:view_email_center') and
 (public.user_mailbox_access(auth.uid(),sender_email,provider) or public.user_mailbox_access(auth.uid(),recipient_email,provider)))
);
insert into public.email_delivery_events(event_key,recipient_email,provider,sender_email,source_reference,provider_message_id,subject)
values
 ('gmail-owner-event','account@bridgeforthomes.com','gmail','client@example.com','account@bridgeforthomes.com','legacy-owner-message','Private owner message'),
 ('resend-shared-event','account@bridgeforthomes.com','resend','client@example.com','account@bridgeforthomes.com','resend-company-message','Shared company mail');

grant usage on schema public to authenticated;
grant usage on schema auth to authenticated;


-- Minimal pg_cron stand-in for isolated migration tests. The migration must
-- retire only the obsolete unscoped Gmail job and preserve unrelated jobs.
create schema if not exists cron;
create table if not exists cron.job (
  jobid bigint primary key,
  jobname text not null
);
insert into cron.job(jobid,jobname) values
  (2,'gmail-sync-every-120-seconds'),
  (99,'bridgefort-gmail-sync-active-mailboxes-v2')
on conflict (jobid) do update set jobname=excluded.jobname;
create or replace function cron.unschedule(p_jobid bigint)
returns boolean
language plpgsql
as $cron$
declare v_deleted integer;
begin
  delete from cron.job where jobid=p_jobid;
  get diagnostics v_deleted = row_count;
  return v_deleted > 0;
end;
$cron$;
