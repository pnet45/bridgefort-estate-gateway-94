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

-- Recreate the legacy permissive policies found in the production database.
-- These must be removed by the hardening migration because permissive policies
-- are OR-combined and would otherwise bypass recipient-only inbox access.
create policy "Admins can delete authorized mailbox emails"
on public.admin_emails for delete to authenticated
using (
  public.user_mailbox_access(auth.uid(), to_email)
  or public.user_mailbox_access(auth.uid(), from_email)
);
create policy "Admins can insert into authorized mailboxes"
on public.admin_emails for insert to authenticated
with check (
  public.user_mailbox_access(auth.uid(), to_email)
  or public.user_mailbox_access(auth.uid(), from_email)
);
create policy "Admins can update authorized mailbox emails"
on public.admin_emails for update to authenticated
using (
  public.user_mailbox_access(auth.uid(), to_email)
  or public.user_mailbox_access(auth.uid(), from_email)
);
create policy "Admins can view authorized mailbox emails"
on public.admin_emails for select to authenticated
using (
  public.user_mailbox_access(auth.uid(), to_email)
  or public.user_mailbox_access(auth.uid(), from_email)
);

-- Both mailboxes are explicitly approved for their respective users.
insert into public.role_default_mailboxes(role_name, mailbox_email, mailbox_provider) values
  ('admin_acct', 'sender@bridgeforthomes.com', 'resend'),
  ('admin_acct', 'recipient@bridgeforthomes.com', 'resend');

insert into public.admin_mailboxes(user_id, mailbox_email, mailbox_provider, status) values
  ('10000000-0000-0000-0000-000000000001', 'sender@bridgeforthomes.com', 'resend', 'active'),
  ('10000000-0000-0000-0000-000000000002', 'recipient@bridgeforthomes.com', 'resend', 'active'),
  ('10000000-0000-0000-0000-000000000008', 'dpo@bridgeforthomes.com', 'gmail', 'active');

-- Seed as the migration/test owner, not as an authenticated mailbox user.
insert into public.admin_emails(id, source, folder, to_email, from_email, subject) values
  ('20000000-0000-0000-0000-000000000001', 'resend', 'inbox', 'recipient@bridgeforthomes.com', 'sender@bridgeforthomes.com', 'Recipient mailbox private'),
  ('20000000-0000-0000-0000-000000000002', 'resend', 'inbox', 'sender@bridgeforthomes.com', 'recipient@bridgeforthomes.com', 'Sender mailbox private'),
  ('20000000-0000-0000-0000-000000000003', 'resend', 'inbox', 'dpo@bridgeforthomes.com', 'external@example.com', 'DPO Gmail mailbox via Resend');
