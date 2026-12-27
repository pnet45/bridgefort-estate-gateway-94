-- This function is invoked only by the admin_mailboxes protection trigger.
-- Revoke direct API execution; trigger invocation remains governed by the
-- trigger definition and executes with the function owner's privileges.
revoke all on function public.protect_active_gmail_assignment_owner()
  from public, anon, authenticated, service_role;
