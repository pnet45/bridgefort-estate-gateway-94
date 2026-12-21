-- Remove the pre-existing permissive mailbox policies that were left behind
-- when the recipient-scoped policies were introduced.
--
-- PostgreSQL combines permissive RLS policies with OR. Keeping these legacy
-- policies would therefore bypass the newer recipient-only Resend inbox rule.
-- This migration removes only the four obsolete policies on admin_emails;
-- it does not modify or delete any message rows or provider-side Resend data.

drop policy if exists "Admins can delete authorized mailbox emails" on public.admin_emails;
drop policy if exists "Admins can insert into authorized mailboxes" on public.admin_emails;
drop policy if exists "Admins can update authorized mailbox emails" on public.admin_emails;
drop policy if exists "Admins can view authorized mailbox emails" on public.admin_emails;
