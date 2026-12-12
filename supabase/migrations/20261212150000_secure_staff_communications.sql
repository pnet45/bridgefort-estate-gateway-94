-- Bridgefort Staff Communications: private, membership-scoped, ciphertext-only messaging foundation.
-- Existing admin_chat_messages are retained as a read-only legacy archive for Global Admins.

CREATE SCHEMA IF NOT EXISTS private;
REVOKE ALL ON SCHEMA private FROM PUBLIC, anon;
GRANT USAGE ON SCHEMA private TO authenticated;

CREATE TABLE IF NOT EXISTS public.staff_chat_conversations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind text NOT NULL DEFAULT 'direct' CHECK (kind IN ('direct','group')),
  title text,
  created_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  last_message_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.staff_chat_members (
  conversation_id uuid NOT NULL REFERENCES public.staff_chat_conversations(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role text NOT NULL DEFAULT 'member' CHECK (role IN ('owner','admin','member')),
  added_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  joined_at timestamptz NOT NULL DEFAULT now(),
  removed_at timestamptz,
  last_read_at timestamptz,
  PRIMARY KEY (conversation_id, user_id)
);
CREATE INDEX IF NOT EXISTS staff_chat_members_user_active_idx
  ON public.staff_chat_members (user_id, conversation_id) WHERE removed_at IS NULL;

CREATE TABLE IF NOT EXISTS public.staff_chat_devices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  device_key_id text NOT NULL,
  device_label text NOT NULL DEFAULT 'This device',
  public_key_jwk jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz,
  UNIQUE (user_id, device_key_id)
);
CREATE INDEX IF NOT EXISTS staff_chat_devices_user_active_idx
  ON public.staff_chat_devices (user_id, created_at DESC) WHERE revoked_at IS NULL;

CREATE TABLE IF NOT EXISTS public.staff_chat_key_envelopes (
  conversation_id uuid NOT NULL REFERENCES public.staff_chat_conversations(id) ON DELETE CASCADE,
  device_id uuid NOT NULL REFERENCES public.staff_chat_devices(id) ON DELETE CASCADE,
  key_version integer NOT NULL CHECK (key_version > 0),
  wrapped_key text NOT NULL,
  iv text NOT NULL,
  salt text NOT NULL,
  sender_public_key_jwk jsonb NOT NULL,
  created_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (conversation_id, device_id, key_version)
);

CREATE TABLE IF NOT EXISTS public.staff_chat_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id uuid NOT NULL REFERENCES public.staff_chat_conversations(id) ON DELETE CASCADE,
  sender_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  ciphertext text NOT NULL,
  iv text NOT NULL,
  key_version integer NOT NULL CHECK (key_version > 0),
  message_type text NOT NULL DEFAULT 'text' CHECK (message_type IN ('text','image','file','audio','system')),
  reply_to_id uuid REFERENCES public.staff_chat_messages(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  edited_at timestamptz,
  deleted_at timestamptz
);
CREATE INDEX IF NOT EXISTS staff_chat_messages_conversation_time_idx
  ON public.staff_chat_messages (conversation_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.staff_chat_attachments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  message_id uuid NOT NULL REFERENCES public.staff_chat_messages(id) ON DELETE CASCADE,
  conversation_id uuid NOT NULL REFERENCES public.staff_chat_conversations(id) ON DELETE CASCADE,
  storage_path text NOT NULL UNIQUE,
  file_name text NOT NULL,
  mime_type text NOT NULL,
  size_bytes bigint NOT NULL CHECK (size_bytes BETWEEN 1 AND 20971520),
  iv text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.staff_chat_reactions (
  message_id uuid NOT NULL REFERENCES public.staff_chat_messages(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  emoji text NOT NULL CHECK (char_length(emoji) BETWEEN 1 AND 16),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (message_id, user_id, emoji)
);

CREATE TABLE IF NOT EXISTS public.staff_chat_read_receipts (
  message_id uuid NOT NULL REFERENCES public.staff_chat_messages(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  read_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (message_id, user_id)
);

CREATE TABLE IF NOT EXISTS public.staff_chat_typing (
  conversation_id uuid NOT NULL REFERENCES public.staff_chat_conversations(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  is_typing boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (conversation_id, user_id)
);

CREATE TABLE IF NOT EXISTS public.staff_chat_calls (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id uuid NOT NULL REFERENCES public.staff_chat_conversations(id) ON DELETE CASCADE,
  initiated_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  call_type text NOT NULL CHECK (call_type IN ('audio','video')),
  status text NOT NULL DEFAULT 'ringing' CHECK (status IN ('ringing','active','ended','missed','declined')),
  created_at timestamptz NOT NULL DEFAULT now(),
  ended_at timestamptz
);
CREATE INDEX IF NOT EXISTS staff_chat_calls_conversation_idx
  ON public.staff_chat_calls (conversation_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.staff_chat_call_signals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  call_id uuid NOT NULL REFERENCES public.staff_chat_calls(id) ON DELETE CASCADE,
  conversation_id uuid NOT NULL REFERENCES public.staff_chat_conversations(id) ON DELETE CASCADE,
  sender_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  recipient_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  signal_type text NOT NULL CHECK (signal_type IN ('offer','answer','ice-candidate','accept','decline','end')),
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '10 minutes')
);
CREATE INDEX IF NOT EXISTS staff_chat_call_signals_recipient_idx
  ON public.staff_chat_call_signals (recipient_id, created_at DESC);

-- Narrow SECURITY DEFINER helpers live outside the exposed public schema.
CREATE OR REPLACE FUNCTION private.staff_chat_is_member(_conversation_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT (SELECT auth.uid()) IS NOT NULL
    AND public.admin_has_permission('admin:staff_chat')
    AND EXISTS (
    SELECT 1 FROM public.staff_chat_members m
    WHERE m.conversation_id = _conversation_id
      AND m.user_id = (SELECT auth.uid())
      AND m.removed_at IS NULL
  );
$$;

CREATE OR REPLACE FUNCTION private.staff_chat_is_creator(_conversation_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT (SELECT auth.uid()) IS NOT NULL
    AND public.admin_has_permission('admin:staff_chat')
    AND EXISTS (
    SELECT 1 FROM public.staff_chat_conversations c
    WHERE c.id = _conversation_id AND c.created_by = (SELECT auth.uid())
  );
$$;

CREATE OR REPLACE FUNCTION private.staff_chat_can_invite(_conversation_id uuid, _target_user_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT (SELECT auth.uid()) IS NOT NULL
    AND public.admin_has_permission('admin:staff_chat')
    AND EXISTS (
      SELECT 1 FROM public.staff_chat_members m
      WHERE m.conversation_id = _conversation_id
        AND m.user_id = (SELECT auth.uid())
        AND m.removed_at IS NULL
    )
    AND EXISTS (
      SELECT 1
      FROM public.admin_roles ar
      JOIN public.role_permissions rp ON rp.role = ar.role_name
      WHERE ar.user_id = _target_user_id
        AND ar.role_name IN ('admin','admin_dir','admin_adm','admin_acct','admin_sales','admin_cs','admin_legal','admin_it','super_admin','associate','manager','team_leader')
        AND rp.permission_key = 'admin:staff_chat'
        AND rp.is_enabled IS NOT FALSE
        AND (ar.expires_at IS NULL OR ar.expires_at > now())
    );
$$;

CREATE OR REPLACE FUNCTION private.staff_chat_can_view_user_devices(_target_user_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT (SELECT auth.uid()) IS NOT NULL
    AND public.admin_has_permission('admin:staff_chat')
    AND EXISTS (
    SELECT 1
    FROM public.staff_chat_members mine
    JOIN public.staff_chat_members theirs ON theirs.conversation_id = mine.conversation_id
    WHERE mine.user_id = (SELECT auth.uid())
      AND mine.removed_at IS NULL
      AND theirs.user_id = _target_user_id
      AND theirs.removed_at IS NULL
  );
$$;

REVOKE ALL ON FUNCTION private.staff_chat_is_member(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION private.staff_chat_is_creator(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION private.staff_chat_can_invite(uuid, uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION private.staff_chat_can_view_user_devices(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.staff_chat_is_member(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION private.staff_chat_is_creator(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION private.staff_chat_can_invite(uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION private.staff_chat_can_view_user_devices(uuid) TO authenticated;

-- The permission is separately assignable in Admin Role Permissions.
INSERT INTO public.role_permissions (role, permission_key, is_enabled)
SELECT roles.role_name, 'admin:staff_chat', true
FROM (VALUES
  ('admin'),('admin_dir'),('admin_adm'),('admin_acct'),('admin_sales'),
  ('admin_cs'),('admin_legal'),('admin_it'),('super_admin'),('associate'),('manager'),('team_leader')
) AS roles(role_name)
WHERE NOT EXISTS (
  SELECT 1 FROM public.role_permissions rp
  WHERE rp.role = roles.role_name AND rp.permission_key = 'admin:staff_chat'
);

ALTER TABLE public.staff_chat_conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.staff_chat_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.staff_chat_devices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.staff_chat_key_envelopes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.staff_chat_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.staff_chat_attachments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.staff_chat_reactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.staff_chat_read_receipts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.staff_chat_typing ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.staff_chat_calls ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.staff_chat_call_signals ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE, DELETE ON
  public.staff_chat_conversations, public.staff_chat_members, public.staff_chat_devices,
  public.staff_chat_key_envelopes, public.staff_chat_messages, public.staff_chat_attachments,
  public.staff_chat_reactions, public.staff_chat_read_receipts, public.staff_chat_typing,
  public.staff_chat_calls, public.staff_chat_call_signals
TO authenticated;

CREATE POLICY staff_chat_conversations_select ON public.staff_chat_conversations
FOR SELECT TO authenticated USING (private.staff_chat_is_member(id));
CREATE POLICY staff_chat_conversations_insert ON public.staff_chat_conversations
FOR INSERT TO authenticated WITH CHECK (
  created_by = (SELECT auth.uid()) AND public.admin_has_permission('admin:staff_chat')
);
CREATE POLICY staff_chat_conversations_update ON public.staff_chat_conversations
FOR UPDATE TO authenticated USING (private.staff_chat_is_creator(id))
WITH CHECK (private.staff_chat_is_creator(id));

CREATE POLICY staff_chat_members_select ON public.staff_chat_members
FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()) OR private.staff_chat_is_member(conversation_id));
CREATE POLICY staff_chat_members_insert ON public.staff_chat_members
FOR INSERT TO authenticated WITH CHECK (
  added_by = (SELECT auth.uid())
  AND (
    (user_id = (SELECT auth.uid()) AND private.staff_chat_is_creator(conversation_id))
    OR private.staff_chat_can_invite(conversation_id, user_id)
  )
);
CREATE POLICY staff_chat_members_update ON public.staff_chat_members
FOR UPDATE TO authenticated
USING (
  private.staff_chat_is_member(conversation_id)
  AND (user_id = (SELECT auth.uid()) OR private.staff_chat_is_creator(conversation_id))
)
WITH CHECK (
  (user_id = (SELECT auth.uid()) AND removed_at IS NOT NULL)
  OR (private.staff_chat_is_creator(conversation_id) AND removed_at IS NOT NULL)
);

CREATE POLICY staff_chat_devices_select ON public.staff_chat_devices
FOR SELECT TO authenticated USING (
  user_id = (SELECT auth.uid()) OR private.staff_chat_can_view_user_devices(user_id)
);
CREATE POLICY staff_chat_devices_insert ON public.staff_chat_devices
FOR INSERT TO authenticated WITH CHECK (user_id = (SELECT auth.uid()) AND revoked_at IS NULL);
CREATE POLICY staff_chat_devices_update ON public.staff_chat_devices
FOR UPDATE TO authenticated USING (user_id = (SELECT auth.uid()))
WITH CHECK (user_id = (SELECT auth.uid()));

CREATE POLICY staff_chat_key_envelopes_select ON public.staff_chat_key_envelopes
FOR SELECT TO authenticated USING (private.staff_chat_is_member(conversation_id));
CREATE POLICY staff_chat_key_envelopes_insert ON public.staff_chat_key_envelopes
FOR INSERT TO authenticated WITH CHECK (
  created_by = (SELECT auth.uid()) AND private.staff_chat_is_member(conversation_id)
);

CREATE POLICY staff_chat_messages_select ON public.staff_chat_messages
FOR SELECT TO authenticated USING (private.staff_chat_is_member(conversation_id));
CREATE POLICY staff_chat_messages_insert ON public.staff_chat_messages
FOR INSERT TO authenticated WITH CHECK (
  sender_id = (SELECT auth.uid()) AND private.staff_chat_is_member(conversation_id)
);
CREATE POLICY staff_chat_messages_update ON public.staff_chat_messages
FOR UPDATE TO authenticated USING (
  sender_id = (SELECT auth.uid()) AND private.staff_chat_is_member(conversation_id) AND deleted_at IS NULL
) WITH CHECK (
  sender_id = (SELECT auth.uid()) AND private.staff_chat_is_member(conversation_id)
);

CREATE POLICY staff_chat_attachments_select ON public.staff_chat_attachments
FOR SELECT TO authenticated USING (private.staff_chat_is_member(conversation_id));
CREATE POLICY staff_chat_attachments_insert ON public.staff_chat_attachments
FOR INSERT TO authenticated WITH CHECK (
  private.staff_chat_is_member(conversation_id)
  AND EXISTS (
    SELECT 1 FROM public.staff_chat_messages m
    WHERE m.id = message_id AND m.conversation_id = staff_chat_attachments.conversation_id
      AND m.sender_id = (SELECT auth.uid())
  )
);
CREATE POLICY staff_chat_attachments_delete ON public.staff_chat_attachments
FOR DELETE TO authenticated USING (
  private.staff_chat_is_member(conversation_id)
  AND EXISTS (
    SELECT 1 FROM public.staff_chat_messages m
    WHERE m.id = message_id AND m.sender_id = (SELECT auth.uid())
  )
);

CREATE POLICY staff_chat_reactions_select ON public.staff_chat_reactions
FOR SELECT TO authenticated USING (
  EXISTS (SELECT 1 FROM public.staff_chat_messages m
    WHERE m.id = message_id AND private.staff_chat_is_member(m.conversation_id))
);
CREATE POLICY staff_chat_reactions_insert ON public.staff_chat_reactions
FOR INSERT TO authenticated WITH CHECK (
  user_id = (SELECT auth.uid())
  AND EXISTS (SELECT 1 FROM public.staff_chat_messages m
    WHERE m.id = message_id AND private.staff_chat_is_member(m.conversation_id))
);
CREATE POLICY staff_chat_reactions_delete ON public.staff_chat_reactions
FOR DELETE TO authenticated USING (user_id = (SELECT auth.uid()));

CREATE POLICY staff_chat_receipts_select ON public.staff_chat_read_receipts
FOR SELECT TO authenticated USING (
  EXISTS (SELECT 1 FROM public.staff_chat_messages m
    WHERE m.id = message_id AND private.staff_chat_is_member(m.conversation_id))
);
CREATE POLICY staff_chat_receipts_insert ON public.staff_chat_read_receipts
FOR INSERT TO authenticated WITH CHECK (
  user_id = (SELECT auth.uid())
  AND EXISTS (SELECT 1 FROM public.staff_chat_messages m
    WHERE m.id = message_id AND private.staff_chat_is_member(m.conversation_id))
);
CREATE POLICY staff_chat_receipts_update ON public.staff_chat_read_receipts
FOR UPDATE TO authenticated USING (user_id = (SELECT auth.uid()))
WITH CHECK (user_id = (SELECT auth.uid()));

CREATE POLICY staff_chat_typing_select ON public.staff_chat_typing
FOR SELECT TO authenticated USING (private.staff_chat_is_member(conversation_id));
CREATE POLICY staff_chat_typing_insert ON public.staff_chat_typing
FOR INSERT TO authenticated WITH CHECK (
  user_id = (SELECT auth.uid()) AND private.staff_chat_is_member(conversation_id)
);
CREATE POLICY staff_chat_typing_update ON public.staff_chat_typing
FOR UPDATE TO authenticated USING (user_id = (SELECT auth.uid()))
WITH CHECK (user_id = (SELECT auth.uid()) AND private.staff_chat_is_member(conversation_id));

CREATE POLICY staff_chat_calls_select ON public.staff_chat_calls
FOR SELECT TO authenticated USING (private.staff_chat_is_member(conversation_id));
CREATE POLICY staff_chat_calls_insert ON public.staff_chat_calls
FOR INSERT TO authenticated WITH CHECK (
  initiated_by = (SELECT auth.uid()) AND private.staff_chat_is_member(conversation_id)
);
CREATE POLICY staff_chat_calls_update ON public.staff_chat_calls
FOR UPDATE TO authenticated USING (private.staff_chat_is_member(conversation_id))
WITH CHECK (private.staff_chat_is_member(conversation_id));

CREATE POLICY staff_chat_signals_select ON public.staff_chat_call_signals
FOR SELECT TO authenticated USING (
  (sender_id = (SELECT auth.uid()) OR recipient_id = (SELECT auth.uid()))
  AND private.staff_chat_is_member(conversation_id)
);
CREATE POLICY staff_chat_signals_insert ON public.staff_chat_call_signals
FOR INSERT TO authenticated WITH CHECK (
  sender_id = (SELECT auth.uid())
  AND recipient_id <> (SELECT auth.uid())
  AND expires_at <= now() + interval '10 minutes'
  AND private.staff_chat_is_member(conversation_id)
  AND EXISTS (
    SELECT 1 FROM public.staff_chat_members m
    WHERE m.conversation_id = staff_chat_call_signals.conversation_id
      AND m.user_id = staff_chat_call_signals.recipient_id
      AND m.removed_at IS NULL
  )
);
CREATE POLICY staff_chat_signals_delete ON public.staff_chat_call_signals
FOR DELETE TO authenticated USING (
  sender_id = (SELECT auth.uid()) OR recipient_id = (SELECT auth.uid())
);

-- Encrypted files are stored as opaque application/octet-stream blobs in a private bucket.
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('staff-chat-attachments', 'staff-chat-attachments', false, 20971520, ARRAY['application/octet-stream'])
ON CONFLICT (id) DO UPDATE SET public = false, file_size_limit = 20971520,
  allowed_mime_types = ARRAY['application/octet-stream'];

CREATE POLICY staff_chat_storage_select ON storage.objects
FOR SELECT TO authenticated USING (
  bucket_id = 'staff-chat-attachments'
  AND private.staff_chat_is_member(((storage.foldername(name))[1])::uuid)
);
CREATE POLICY staff_chat_storage_insert ON storage.objects
FOR INSERT TO authenticated WITH CHECK (
  bucket_id = 'staff-chat-attachments'
  AND private.staff_chat_is_member(((storage.foldername(name))[1])::uuid)
);
CREATE POLICY staff_chat_storage_delete ON storage.objects
FOR DELETE TO authenticated USING (
  bucket_id = 'staff-chat-attachments'
  AND private.staff_chat_is_member(((storage.foldername(name))[1])::uuid)
);

-- Preserve old group-chat history, but stop exposing plaintext messages to ordinary staff.
DROP POLICY IF EXISTS "Admins can manage chat messages" ON public.admin_chat_messages;
DROP POLICY IF EXISTS super_admin_all_delete ON public.admin_chat_messages;
DROP POLICY IF EXISTS super_admin_all_insert ON public.admin_chat_messages;
DROP POLICY IF EXISTS super_admin_all_select ON public.admin_chat_messages;
DROP POLICY IF EXISTS super_admin_all_update ON public.admin_chat_messages;
REVOKE INSERT, UPDATE, DELETE ON public.admin_chat_messages FROM authenticated;
GRANT SELECT ON public.admin_chat_messages TO authenticated;
CREATE POLICY legacy_admin_chat_global_admin_read ON public.admin_chat_messages
FOR SELECT TO authenticated USING (public.is_super_admin());

-- Publish membership-scoped tables for realtime updates.
DO $$
DECLARE t text;
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    FOREACH t IN ARRAY ARRAY[
      'staff_chat_conversations','staff_chat_members','staff_chat_messages',
      'staff_chat_reactions','staff_chat_read_receipts','staff_chat_typing',
      'staff_chat_calls','staff_chat_call_signals'
    ] LOOP
      IF NOT EXISTS (
        SELECT 1 FROM pg_publication_tables
        WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = t
      ) THEN
        EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', t);
      END IF;
    END LOOP;
  END IF;
END $$;
