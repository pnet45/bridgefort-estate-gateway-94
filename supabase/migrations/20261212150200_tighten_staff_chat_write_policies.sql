-- Tighten column-level write access and prevent envelope/call signal cross-conversation abuse.
DROP POLICY IF EXISTS staff_chat_members_insert ON public.staff_chat_members;
CREATE POLICY staff_chat_members_insert ON public.staff_chat_members
FOR INSERT TO authenticated WITH CHECK (
  added_by = (SELECT auth.uid())
  AND (
    (user_id = (SELECT auth.uid()) AND role = 'owner' AND private.staff_chat_is_creator(conversation_id))
    OR (role = 'member' AND private.staff_chat_can_invite(conversation_id, user_id))
  )
);

REVOKE UPDATE ON public.staff_chat_members FROM authenticated;
GRANT UPDATE (removed_at, last_read_at) ON public.staff_chat_members TO authenticated;
REVOKE UPDATE ON public.staff_chat_messages FROM authenticated;
GRANT UPDATE (ciphertext, iv, key_version, reply_to_id, edited_at, deleted_at)
  ON public.staff_chat_messages TO authenticated;
REVOKE UPDATE ON public.staff_chat_calls FROM authenticated;
GRANT UPDATE (status, ended_at) ON public.staff_chat_calls TO authenticated;
REVOKE UPDATE ON public.staff_chat_call_participants FROM authenticated;
GRANT UPDATE (left_at) ON public.staff_chat_call_participants TO authenticated;
REVOKE UPDATE ON public.staff_chat_read_receipts FROM authenticated;
GRANT UPDATE (read_at) ON public.staff_chat_read_receipts TO authenticated;
REVOKE UPDATE ON public.staff_chat_typing FROM authenticated;
GRANT UPDATE (is_typing, updated_at) ON public.staff_chat_typing TO authenticated;

ALTER TABLE public.staff_chat_key_envelopes
  ADD COLUMN IF NOT EXISTS sender_device_id uuid REFERENCES public.staff_chat_devices(id) ON DELETE RESTRICT;
ALTER TABLE public.staff_chat_key_envelopes ALTER COLUMN sender_device_id SET NOT NULL;

DROP POLICY IF EXISTS staff_chat_key_envelopes_insert ON public.staff_chat_key_envelopes;
CREATE POLICY staff_chat_key_envelopes_insert ON public.staff_chat_key_envelopes
FOR INSERT TO authenticated WITH CHECK (
  created_by = (SELECT auth.uid())
  AND private.staff_chat_is_member(conversation_id)
  AND EXISTS (
    SELECT 1 FROM public.staff_chat_devices sender_device
    WHERE sender_device.id = staff_chat_key_envelopes.sender_device_id
      AND sender_device.user_id = (SELECT auth.uid())
      AND sender_device.public_key_jwk = staff_chat_key_envelopes.sender_public_key_jwk
      AND sender_device.revoked_at IS NULL
  )
  AND EXISTS (
    SELECT 1
    FROM public.staff_chat_devices d
    JOIN public.staff_chat_members m ON m.user_id = d.user_id
    WHERE d.id = staff_chat_key_envelopes.device_id
      AND m.conversation_id = staff_chat_key_envelopes.conversation_id
      AND m.removed_at IS NULL
      AND d.revoked_at IS NULL
  )
);

DROP POLICY IF EXISTS staff_chat_call_signals_insert ON public.staff_chat_call_signals;
CREATE POLICY staff_chat_call_signals_insert ON public.staff_chat_call_signals
FOR INSERT TO authenticated WITH CHECK (
  sender_id = (SELECT auth.uid())
  AND recipient_id <> (SELECT auth.uid())
  AND expires_at > now()
  AND expires_at <= now() + interval '10 minutes'
  AND private.staff_chat_is_member(conversation_id)
  AND EXISTS (
    SELECT 1 FROM public.staff_chat_calls c
    WHERE c.id = staff_chat_call_signals.call_id
      AND c.conversation_id = staff_chat_call_signals.conversation_id
  )
  AND EXISTS (
    SELECT 1 FROM public.staff_chat_members m
    WHERE m.conversation_id = staff_chat_call_signals.conversation_id
      AND m.user_id = staff_chat_call_signals.recipient_id
      AND m.removed_at IS NULL
  )
);

DROP POLICY IF EXISTS staff_chat_storage_delete ON storage.objects;
CREATE POLICY staff_chat_storage_delete ON storage.objects
FOR DELETE TO authenticated USING (
  bucket_id = 'staff-chat-attachments'
  AND EXISTS (
    SELECT 1
    FROM public.staff_chat_attachments a
    JOIN public.staff_chat_messages m ON m.id = a.message_id
    WHERE a.storage_path = storage.objects.name
      AND a.conversation_id = ((storage.foldername(storage.objects.name))[1])::uuid
      AND m.sender_id = (SELECT auth.uid())
  )
);

DROP POLICY IF EXISTS staff_chat_receipts_update ON public.staff_chat_read_receipts;
CREATE POLICY staff_chat_receipts_update ON public.staff_chat_read_receipts
FOR UPDATE TO authenticated USING (
  user_id = (SELECT auth.uid())
  AND EXISTS (
    SELECT 1 FROM public.staff_chat_messages m
    WHERE m.id = message_id AND private.staff_chat_is_member(m.conversation_id)
  )
) WITH CHECK (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS staff_chat_reactions_delete ON public.staff_chat_reactions;
CREATE POLICY staff_chat_reactions_delete ON public.staff_chat_reactions
FOR DELETE TO authenticated USING (
  user_id = (SELECT auth.uid())
  AND EXISTS (
    SELECT 1 FROM public.staff_chat_messages m
    WHERE m.id = message_id AND private.staff_chat_is_member(m.conversation_id)
  )
);

DROP POLICY IF EXISTS staff_chat_key_envelopes_select ON public.staff_chat_key_envelopes;
CREATE POLICY staff_chat_key_envelopes_select ON public.staff_chat_key_envelopes
FOR SELECT TO authenticated USING (
  private.staff_chat_is_member(conversation_id)
  AND EXISTS (
    SELECT 1 FROM public.staff_chat_devices d
    WHERE d.id = staff_chat_key_envelopes.device_id
      AND d.user_id = (SELECT auth.uid())
      AND d.revoked_at IS NULL
  )
);
