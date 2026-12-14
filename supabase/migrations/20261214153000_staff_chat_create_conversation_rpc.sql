-- Create conversations and their owner membership atomically using the caller's JWT identity.
-- This avoids relying on a client-supplied created_by value while preserving the
-- release gate and the explicit staff-chat permission check.
CREATE OR REPLACE FUNCTION public.staff_chat_create_conversation(
  _kind text,
  _title text DEFAULT NULL
)
RETURNS public.staff_chat_conversations
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_user_id uuid := auth.uid();
  v_conversation public.staff_chat_conversations;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication is required to create a staff conversation'
      USING ERRCODE = '42501';
  END IF;

  IF NOT private.staff_chat_release_enabled()
     OR NOT public.admin_has_permission('admin:staff_chat', v_user_id) THEN
    RAISE EXCEPTION 'Staff Communications is not released or this account lacks permission'
      USING ERRCODE = '42501';
  END IF;

  IF _kind NOT IN ('direct', 'group') THEN
    RAISE EXCEPTION 'Conversation kind must be direct or group'
      USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.staff_chat_conversations (kind, title, created_by)
  VALUES (_kind, CASE WHEN _kind = 'group' THEN NULLIF(btrim(_title), '') ELSE NULL END, v_user_id)
  RETURNING * INTO v_conversation;

  INSERT INTO public.staff_chat_members (conversation_id, user_id, role, added_by)
  VALUES (v_conversation.id, v_user_id, 'owner', v_user_id);

  RETURN v_conversation;
END;
$function$;

REVOKE ALL ON FUNCTION public.staff_chat_create_conversation(text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.staff_chat_create_conversation(text, text) TO authenticated;
