CREATE TABLE IF NOT EXISTS public.staff_chat_release_control (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  secure_workspace_verified boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO public.staff_chat_release_control(singleton, secure_workspace_verified)
VALUES (true, false)
ON CONFLICT (singleton) DO NOTHING;
ALTER TABLE public.staff_chat_release_control ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.staff_chat_release_control FROM PUBLIC, anon, authenticated;

-- Staff-chat directory exposes only active staff identities and public device keys to authorized staff.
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
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT public.admin_has_permission('admin:staff_chat', (SELECT auth.uid())) THEN
    RAISE EXCEPTION 'Staff communications permission required' USING ERRCODE = '42501';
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
$$;
REVOKE ALL ON FUNCTION public.staff_chat_directory() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.staff_chat_directory() TO authenticated;

-- Device public keys are not secret; restrict column access to public identity metadata only.
REVOKE SELECT ON public.staff_chat_devices FROM authenticated;
GRANT SELECT (id, user_id, device_key_id, device_label, public_key_jwk, created_at, last_seen_at, revoked_at)
  ON public.staff_chat_devices TO authenticated;

CREATE OR REPLACE FUNCTION private.staff_chat_target_has_permission(_target_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $staff_chat_target$
  SELECT (SELECT auth.uid()) IS NOT NULL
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
$staff_chat_target$;
REVOKE ALL ON FUNCTION private.staff_chat_target_has_permission(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION private.staff_chat_target_has_permission(uuid) TO authenticated;

DROP POLICY IF EXISTS staff_chat_devices_directory_select ON public.staff_chat_devices;
CREATE POLICY staff_chat_devices_directory_select ON public.staff_chat_devices
FOR SELECT TO authenticated
USING (
  revoked_at IS NULL
  AND public.admin_has_permission('admin:staff_chat', (SELECT auth.uid()))
  AND private.staff_chat_target_has_permission(user_id)
);

-- Keep conversation ordering current without allowing clients to write arbitrary conversation metadata.
CREATE OR REPLACE FUNCTION private.staff_chat_touch_conversation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  UPDATE public.staff_chat_conversations
  SET last_message_at = NEW.created_at, updated_at = now()
  WHERE id = NEW.conversation_id;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION private.staff_chat_touch_conversation() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS staff_chat_message_touch_conversation ON public.staff_chat_messages;
CREATE TRIGGER staff_chat_message_touch_conversation
AFTER INSERT ON public.staff_chat_messages
FOR EACH ROW EXECUTE FUNCTION private.staff_chat_touch_conversation();
