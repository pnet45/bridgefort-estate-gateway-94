-- Private, account-scoped live support conversations.
-- Only users, the canonical IT Support role (admin_it), and Global Admin can access a conversation.
CREATE TABLE IF NOT EXISTS public.support_live_conversations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  requester_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  subject text NOT NULL DEFAULT 'Live IT support' CHECK (char_length(trim(subject)) BETWEEN 3 AND 160),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','in_progress','resolved','closed')),
  assigned_to uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS support_live_conversations_requester_idx
  ON public.support_live_conversations (requester_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS support_live_conversations_queue_idx
  ON public.support_live_conversations (status, updated_at DESC);

CREATE TABLE IF NOT EXISTS public.support_live_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id uuid NOT NULL REFERENCES public.support_live_conversations(id) ON DELETE CASCADE,
  sender_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  body text NOT NULL CHECK (char_length(trim(body)) BETWEEN 1 AND 8000),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS support_live_messages_conversation_idx
  ON public.support_live_messages (conversation_id, created_at ASC);

CREATE OR REPLACE FUNCTION public.is_live_chat_support_agent(_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT _user_id = auth.uid() AND (
    COALESCE(public.is_global_admin(_user_id), false)
    OR EXISTS (
      SELECT 1 FROM public.admin_roles ar
      WHERE ar.user_id = _user_id
        AND ar.role_name = 'admin_it'
        AND (ar.expires_at IS NULL OR ar.expires_at > now())
    )
  );
$$;
REVOKE ALL ON FUNCTION public.is_live_chat_support_agent(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_live_chat_support_agent(uuid) TO authenticated;

ALTER TABLE public.support_live_conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.support_live_messages ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.support_live_conversations, public.support_live_messages FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.support_live_conversations TO authenticated;
GRANT INSERT (requester_id, subject) ON public.support_live_conversations TO authenticated;
GRANT UPDATE (status, assigned_to) ON public.support_live_conversations TO authenticated;
GRANT SELECT ON public.support_live_messages TO authenticated;
GRANT INSERT (conversation_id, sender_id, body) ON public.support_live_messages TO authenticated;

DROP POLICY IF EXISTS support_live_conversations_read_private ON public.support_live_conversations;
CREATE POLICY support_live_conversations_read_private ON public.support_live_conversations
FOR SELECT TO authenticated
USING (requester_id = auth.uid() OR public.is_live_chat_support_agent(auth.uid()));

DROP POLICY IF EXISTS support_live_conversations_create_own ON public.support_live_conversations;
CREATE POLICY support_live_conversations_create_own ON public.support_live_conversations
FOR INSERT TO authenticated
WITH CHECK (requester_id = auth.uid() AND status = 'open' AND assigned_to IS NULL);

DROP POLICY IF EXISTS support_live_conversations_update_support_only ON public.support_live_conversations;
CREATE POLICY support_live_conversations_update_support_only ON public.support_live_conversations
FOR UPDATE TO authenticated
USING (public.is_live_chat_support_agent(auth.uid()))
WITH CHECK (public.is_live_chat_support_agent(auth.uid()));

DROP POLICY IF EXISTS support_live_messages_read_private ON public.support_live_messages;
CREATE POLICY support_live_messages_read_private ON public.support_live_messages
FOR SELECT TO authenticated
USING (
  public.is_live_chat_support_agent(auth.uid())
  OR EXISTS (
    SELECT 1 FROM public.support_live_conversations c
    WHERE c.id = conversation_id AND c.requester_id = auth.uid()
  )
);

DROP POLICY IF EXISTS support_live_messages_create_private ON public.support_live_messages;
CREATE POLICY support_live_messages_create_private ON public.support_live_messages
FOR INSERT TO authenticated
WITH CHECK (
  sender_id = auth.uid()
  AND (
    public.is_live_chat_support_agent(auth.uid())
    OR EXISTS (
      SELECT 1 FROM public.support_live_conversations c
      WHERE c.id = conversation_id
        AND c.requester_id = auth.uid()
        AND c.status IN ('open','in_progress')
    )
  )
);

-- Enable Realtime delivery where the standard Supabase publication exists.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'support_live_conversations') THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.support_live_conversations;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'support_live_messages') THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.support_live_messages;
    END IF;
  END IF;
END $$;
