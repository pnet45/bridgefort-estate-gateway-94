-- Disposable Email Center assignment fixture. Used only by isolated PostgreSQL CI.
\set ON_ERROR_STOP on
create table if not exists public.profiles (
  id uuid primary key,
  first_name text,
  last_name text
);
insert into public.profiles(id,first_name,last_name) values
 ('10000000-0000-0000-0000-000000000001','Ada','Accounts'),
 ('10000000-0000-0000-0000-000000000002','Ben','Accounts'),
 ('10000000-0000-0000-0000-000000000005','Global','Manager')
on conflict (id) do update set first_name=excluded.first_name,last_name=excluded.last_name;

insert into public.admin_mailboxes(user_id,mailbox_email,mailbox_provider,status)
values
 ('10000000-0000-0000-0000-000000000001','account@bridgeforthomes.com','gmail','active'),
 ('10000000-0000-0000-0000-000000000002','sales@bridgeforthomes.com','gmail','active')
on conflict do nothing;

create table if not exists public.admin_emails (
 id uuid primary key,
 source text not null,
 from_email text not null,
 to_email text not null,
 subject text not null default '',
 body text not null default ''
);
create table if not exists public.email_delivery_events (
 id uuid primary key,
 event_key text not null unique,
 provider text not null,
 sender_email text,
 recipient_email text not null,
 metadata jsonb not null default '{}'::jsonb
);
alter table public.email_delivery_events enable row level security;
grant select on public.email_delivery_events to authenticated;

insert into public.admin_permission_test_users(user_id,permission) values
 ('10000000-0000-0000-0000-000000000001','admin:view_email_center'),
 ('10000000-0000-0000-0000-000000000002','admin:view_email_center'),
 ('10000000-0000-0000-0000-000000000003','admin:view_email_center')
on conflict do nothing;

insert into public.email_delivery_events(id,event_key,provider,sender_email,recipient_email) values
 ('30000000-0000-0000-0000-000000000001','account-inbound','gmail','client@example.com','account@bridgeforthomes.com'),
 ('30000000-0000-0000-0000-000000000002','account-outbound','gmail','account@bridgeforthomes.com','client@example.com'),
 ('30000000-0000-0000-0000-000000000003','sales-inbound','gmail','client@example.com','sales@bridgeforthomes.com'),
 ('30000000-0000-0000-0000-000000000004','unassigned-event','gmail','client@example.com','unassigned@bridgeforthomes.com')
on conflict (id) do nothing;

create table if not exists public.email_logs (
 id uuid primary key default gen_random_uuid(),
 recipient_email text not null default '',
 subject text not null default '',
 body text not null default ''
);
create table if not exists public.contact_messages (
 id uuid primary key default gen_random_uuid(),
 email text not null default '',
 name text not null default '',
 subject text not null default '',
 message text not null default ''
);

insert into public.admin_emails(id,source,from_email,to_email,subject,body)
values ('20000000-0000-0000-0000-000000000001','gmail','client@example.com','account@bridgeforthomes.com','Test enquiry','Please call me')
on conflict (id) do nothing;

create or replace function public.can_manage_mailboxes(_user_id uuid default auth.uid())
returns boolean language sql stable security definer set search_path=public
as $$ select public.is_global_admin(_user_id) or public.user_has_permission(_user_id,'admin:manage_mailboxes') $$;
grant execute on function public.can_manage_mailboxes(uuid) to authenticated, service_role;
create or replace function public.admin_has_permission(_permission text, _user_id uuid default auth.uid())
returns boolean language sql stable security definer set search_path=public
as $ select public.is_global_admin(_user_id) or public.user_has_permission(_user_id,_permission) $;
grant execute on function public.admin_has_permission(text,uuid) to authenticated, service_role;

