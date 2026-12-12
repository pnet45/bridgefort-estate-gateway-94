-- Participant roster for encrypted peer-to-peer staff calls.
CREATE TABLE IF NOT EXISTS public.staff_chat_call_participants (
  call_id uuid NOT NULL REFERENCES public.staff_chat_calls(id) ON DELETE CASCADE,
  conversation_id uuid NOT NULL REFERENCES public.staff_chat_conversations(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  joined_at timestamptz NOT NULL DEFAULT now(),
  left_at timestamptz,
  PRIMARY KEY (call_id, user_id)
);
CREATE INDEX IF NOT EXISTS staff_chat_call_participants_active_idx
  ON public.staff_chat_call_participants (call_id, user_id) WHERE left_at IS NULL;

ALTER TABLE public.staff_chat_call_participants ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE ON public.staff_chat_call_participants TO authenticated;

CREATE POLICY staff_chat_call_participants_select ON public.staff_chat_call_participants
FOR SELECT TO authenticated USING (private.staff_chat_is_member(conversation_id));
CREATE POLICY staff_chat_call_participants_insert ON public.staff_chat_call_participants
FOR INSERT TO authenticated WITH CHECK (
  user_id = (SELECT auth.uid())
  AND private.staff_chat_is_member(conversation_id)
  AND EXISTS (
    SELECT 1 FROM public.staff_chat_calls c
    WHERE c.id = call_id AND c.conversation_id = staff_chat_call_participants.conversation_id
  )
);
CREATE POLICY staff_chat_call_participants_update ON public.staff_chat_call_participants
FOR UPDATE TO authenticated
USING (user_id = (SELECT auth.uid()) AND private.staff_chat_is_member(conversation_id))
WITH CHECK (user_id = (SELECT auth.uid()) AND private.staff_chat_is_member(conversation_id));

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime')
    AND NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime' AND schemaname = 'public'
        AND tablename = 'staff_chat_call_participants'
    )
  THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.staff_chat_call_participants;
  END IF;
END $$;
