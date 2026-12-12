-- Fail-closed server-side release gate for Staff Communications.
-- The secure workspace remains inaccessible until an independent cryptographic
-- audit and real-device rollout verification have been completed.
CREATE OR REPLACE FUNCTION private.staff_chat_release_enabled()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
  SELECT COALESCE((
    SELECT rc.secure_workspace_verified
    FROM public.staff_chat_release_control rc
    WHERE rc.singleton = true
  ), false);
$function$;

REVOKE ALL ON FUNCTION private.staff_chat_release_enabled() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.staff_chat_release_enabled() TO authenticated;

CREATE OR REPLACE FUNCTION private.staff_chat_is_member(_conversation_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $function$
  SELECT private.staff_chat_release_enabled()
    AND (SELECT auth.uid()) IS NOT NULL
    AND public.admin_has_permission('admin:staff_chat', (SELECT auth.uid()))
    AND EXISTS (
      SELECT 1 FROM public.staff_chat_members m
      WHERE m.conversation_id = _conversation_id
        AND m.user_id = (SELECT auth.uid())
        AND m.removed_at IS NULL
    );
$function$;

CREATE OR REPLACE FUNCTION private.staff_chat_is_creator(_conversation_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $function$
  SELECT private.staff_chat_release_enabled()
    AND (SELECT auth.uid()) IS NOT NULL
    AND public.admin_has_permission('admin:staff_chat', (SELECT auth.uid()))
    AND EXISTS (
      SELECT 1 FROM public.staff_chat_conversations c
      WHERE c.id = _conversation_id AND c.created_by = (SELECT auth.uid())
    );
$function$;

CREATE OR REPLACE FUNCTION private.staff_chat_can_invite(_conversation_id uuid, _target_user_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $function$
  SELECT private.staff_chat_release_enabled()
    AND (SELECT auth.uid()) IS NOT NULL
    AND public.admin_has_permission('admin:staff_chat', (SELECT auth.uid()))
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
$function$;

CREATE OR REPLACE FUNCTION private.staff_chat_can_view_user_devices(_target_user_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $function$
  SELECT private.staff_chat_release_enabled()
    AND (SELECT auth.uid()) IS NOT NULL
    AND public.admin_has_permission('admin:staff_chat', (SELECT auth.uid()))
    AND EXISTS (
      SELECT 1
      FROM public.staff_chat_members mine
      JOIN public.staff_chat_members theirs ON theirs.conversation_id = mine.conversation_id
      WHERE mine.user_id = (SELECT auth.uid())
        AND mine.removed_at IS NULL
        AND theirs.user_id = _target_user_id
    );
$function$;

CREATE OR REPLACE FUNCTION private.staff_chat_target_has_permission(_target_user_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $function$
  SELECT private.staff_chat_release_enabled()
    AND (SELECT auth.uid()) IS NOT NULL
    AND public.admin_has_permission('admin:staff_chat', (SELECT auth.uid()))
    AND EXISTS (
      SELECT 1
      FROM public.admin_roles ar
      JOIN public.role_permissions rp ON rp.role = ar.role_name
      WHERE ar.user_id = _target_user_id
        AND rp.permission_key = 'admin:staff_chat'
        AND rp.is_enabled IS NOT FALSE
        AND (ar.expires_at IS NULL OR ar.expires_at > now())
    );
$function$;

DROP POLICY IF EXISTS staff_chat_conversations_insert ON public.staff_chat_conversations;
CREATE POLICY staff_chat_conversations_insert ON public.staff_chat_conversations
FOR INSERT TO authenticated WITH CHECK (
  private.staff_chat_release_enabled()
  AND created_by = (SELECT auth.uid())
  AND public.admin_has_permission('admin:staff_chat', (SELECT auth.uid()))
);

DROP POLICY IF EXISTS staff_chat_members_select ON public.staff_chat_members;
CREATE POLICY staff_chat_members_select ON public.staff_chat_members
FOR SELECT TO authenticated USING (
  private.staff_chat_release_enabled()
  AND (user_id = (SELECT auth.uid()) OR private.staff_chat_is_member(conversation_id))
);

DROP POLICY IF EXISTS staff_chat_devices_select ON public.staff_chat_devices;
CREATE POLICY staff_chat_devices_select ON public.staff_chat_devices
FOR SELECT TO authenticated USING (
  private.staff_chat_release_enabled()
  AND (user_id = (SELECT auth.uid()) OR private.staff_chat_can_view_user_devices(user_id))
);

DROP POLICY IF EXISTS staff_chat_devices_insert ON public.staff_chat_devices;
CREATE POLICY staff_chat_devices_insert ON public.staff_chat_devices
FOR INSERT TO authenticated WITH CHECK (
  private.staff_chat_release_enabled()
  AND user_id = (SELECT auth.uid())
  AND revoked_at IS NULL
);

DROP POLICY IF EXISTS staff_chat_devices_update ON public.staff_chat_devices;
CREATE POLICY staff_chat_devices_update ON public.staff_chat_devices
FOR UPDATE TO authenticated
USING (private.staff_chat_release_enabled() AND user_id = (SELECT auth.uid()))
WITH CHECK (private.staff_chat_release_enabled() AND user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS staff_chat_devices_directory_select ON public.staff_chat_devices;
CREATE POLICY staff_chat_devices_directory_select ON public.staff_chat_devices
FOR SELECT TO authenticated USING (
  private.staff_chat_release_enabled()
  AND revoked_at IS NULL
  AND public.admin_has_permission('admin:staff_chat', (SELECT auth.uid()))
  AND private.staff_chat_target_has_permission(user_id)
);

DROP POLICY IF EXISTS staff_chat_signals_delete ON public.staff_chat_call_signals;
CREATE POLICY staff_chat_signals_delete ON public.staff_chat_call_signals
FOR DELETE TO authenticated USING (
  private.staff_chat_release_enabled()
  AND (sender_id = (SELECT auth.uid()) OR recipient_id = (SELECT auth.uid()))
);

CREATE OR REPLACE FUNCTION public.staff_chat_directory()
RETURNS TABLE (
  user_id uuid,
  role_name text,
  first_name text,
  last_name text,
  profile_picture_url text
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
  IF auth.uid() IS NULL
    OR NOT private.staff_chat_release_enabled()
    OR NOT public.admin_has_permission('admin:staff_chat', auth.uid())
  THEN
    RAISE EXCEPTION 'Staff communications is not released or permission is missing'
      USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT DISTINCT ON (ar.user_id)
    ar.user_id,
    ar.role_name,
    p.first_name,
    p.last_name,
    p.profile_picture_url
  FROM public.admin_roles ar
  LEFT JOIN public.profiles p ON p.id = ar.user_id
  WHERE ar.role_name IN ('admin','admin_dir','admin_adm','admin_acct','admin_sales','admin_cs','admin_legal','admin_it','super_admin','associate','manager','team_leader')
    AND (ar.expires_at IS NULL OR ar.expires_at > now())
    AND EXISTS (
      SELECT 1 FROM public.role_permissions rp
      WHERE rp.role = ar.role_name
        AND rp.permission_key = 'admin:staff_chat'
        AND rp.is_enabled IS NOT FALSE
    )
  ORDER BY ar.user_id, ar.granted_at DESC;
END;
$function$;

REVOKE ALL ON FUNCTION public.staff_chat_directory() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.staff_chat_directory() TO authenticated;
