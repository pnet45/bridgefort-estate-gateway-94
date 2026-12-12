-- Disposable-only fixture for the internal automation table privilege test.
\set ON_ERROR_STOP on

CREATE TABLE public.automation_secrets (
  secret_name text PRIMARY KEY,
  secret_hash text NOT NULL,
  is_active boolean NOT NULL DEFAULT true
);
CREATE TABLE public.inactive_account_reminders (
  user_id uuid PRIMARY KEY,
  email text NOT NULL,
  last_login_at timestamptz,
  last_sent_at timestamptz,
  status text,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.automation_secrets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inactive_account_reminders ENABLE ROW LEVEL SECURITY;

-- Simulate the broad historical grants found during the read-only production audit.
GRANT ALL ON TABLE public.automation_secrets, public.inactive_account_reminders
  TO anon, authenticated, service_role;
