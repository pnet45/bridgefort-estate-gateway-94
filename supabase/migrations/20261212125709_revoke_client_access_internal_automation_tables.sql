-- These tables contain cron authorization hashes and account reminder history.
-- Their callers use the Supabase service role; client API roles must not receive
-- direct table privileges. RLS remains enabled with no client-facing policies.
REVOKE ALL ON TABLE public.automation_secrets, public.inactive_account_reminders
  FROM PUBLIC, anon, authenticated;
