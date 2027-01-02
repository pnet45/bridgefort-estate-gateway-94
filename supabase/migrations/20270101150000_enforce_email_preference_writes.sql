-- Keep email preference writes behind the authenticated preference-management Edge Function.
-- Users may read their own preferences, but cannot write a true value that bypasses
-- the email-address suppression list or newsletter subscription synchronisation.
drop policy if exists "Users can insert own email preferences" on public.email_preferences;
drop policy if exists "Users can update own email preferences" on public.email_preferences;
revoke insert, update, delete on public.email_preferences from anon, authenticated;
grant select on public.email_preferences to authenticated;
grant all on public.email_preferences to service_role;

-- The Edge Function uses the service role after validating the caller's JWT.
-- The existing invoker RPC remains available to the service role for campaign checks.
