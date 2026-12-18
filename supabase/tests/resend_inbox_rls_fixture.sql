-- Disposable fixture for Resend inbound recipient-scoped RLS tests.
-- This file is used only by the isolated PostgreSQL CI service.
\set ON_ERROR_STOP on

create table public.admin_emails (
  id uuid primary key default gen_random_uuid(),
  source text,
  folder text,
  to_email text,
  from_email text,
  subject text
);
alter table public.admin_emails enable row level security;
grant select, insert, update, delete on public.admin_emails to authenticated;

-- Both mailboxes are explicitly approved for their respective users.
insert into public.role_default_mailboxes(role_name, mailbox_email, mailbox_provider) values
  ('admin_acct', 'sender@bridgeforthomes.com', 'resend'),
  ('admin_acct', 'recipient@bridgeforthomes.com', 'resend');

insert into public.admin_mailboxes(user_id, mailbox_email, mailbox_provider, status) values
  ('10000000-0000-0000-0000-000000000001', 'sender@bridgeforthomes.com', 'resend', 'active'),
  ('10000000-0000-0000-0000-000000000002', 'recipient@bridgeforthomes.com', 'resend', 'active');

-- Seed as the migration/test owner, not as an authenticated mailbox user.
insert into public.admin_emails(id, source, folder, to_email, from_email, subject) values
  ('20000000-0000-0000-0000-000000000001', 'resend', 'inbox', 'recipient@bridgeforthomes.com', 'sender@bridgeforthomes.com', 'Recipient mailbox private'),
  ('20000000-0000-0000-0000-000000000002', 'resend', 'inbox', 'sender@bridgeforthomes.com', 'recipient@bridgeforthomes.com', 'Sender mailbox private');
