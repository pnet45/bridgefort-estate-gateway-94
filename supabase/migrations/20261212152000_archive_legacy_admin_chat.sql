-- Apply only after the secure Staff Communications workspace is enabled and verified.
ALTER TABLE public.admin_chat_messages ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Admins can manage chat messages" ON public.admin_chat_messages;
DROP POLICY IF EXISTS super_admin_all_delete ON public.admin_chat_messages;
DROP POLICY IF EXISTS super_admin_all_insert ON public.admin_chat_messages;
DROP POLICY IF EXISTS super_admin_all_select ON public.admin_chat_messages;
DROP POLICY IF EXISTS super_admin_all_update ON public.admin_chat_messages;
DROP POLICY IF EXISTS legacy_admin_chat_global_admin_read ON public.admin_chat_messages;

REVOKE ALL ON public.admin_chat_messages FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.admin_chat_messages TO authenticated;
CREATE POLICY legacy_admin_chat_global_admin_read ON public.admin_chat_messages
FOR SELECT TO authenticated USING (public.is_super_admin());
