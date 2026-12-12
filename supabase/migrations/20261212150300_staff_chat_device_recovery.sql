-- Recovery backups are ciphertext protected by a high-entropy recovery code that is never uploaded.
CREATE TABLE IF NOT EXISTS public.staff_chat_device_backups (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  device_key_id text NOT NULL,
  public_key_jwk jsonb NOT NULL,
  encrypted_private_key text NOT NULL,
  recovery_iv text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, device_key_id)
);
ALTER TABLE public.staff_chat_device_backups ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.staff_chat_device_backups FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.staff_chat_device_backups TO authenticated;

CREATE POLICY staff_chat_device_backups_select_own ON public.staff_chat_device_backups
FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()));
CREATE POLICY staff_chat_device_backups_insert_own ON public.staff_chat_device_backups
FOR INSERT TO authenticated WITH CHECK (user_id = (SELECT auth.uid()));
CREATE POLICY staff_chat_device_backups_update_own ON public.staff_chat_device_backups
FOR UPDATE TO authenticated USING (user_id = (SELECT auth.uid()))
WITH CHECK (user_id = (SELECT auth.uid()));
