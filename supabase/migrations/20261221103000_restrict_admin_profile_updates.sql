-- Restrict administrative profile writes to the designated account-security group.
-- Admin-Dir / $Admin, Manager, and IT Admin may manage other users' profiles.
-- Existing self-service profile updates and profile reads remain unchanged.

CREATE OR REPLACE FUNCTION public.can_manage_user_accounts()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
  SELECT auth.uid() IS NOT NULL
    AND (
      EXISTS (
        SELECT 1 FROM public.admin_roles ar
        WHERE ar.user_id = auth.uid()
          AND ar.role_name IN ('admin_dir', 'super_admin', 'admin_it')
          AND (ar.expires_at IS NULL OR ar.expires_at > now())
      )
      OR EXISTS (
        SELECT 1 FROM public.user_roles ur
        WHERE ur.user_id = auth.uid() AND ur.role = 'manager'
      )
      OR EXISTS (
        SELECT 1 FROM public.users u
        WHERE u.id = auth.uid() AND u.role = 'manager'
      )
    );
$function$;

REVOKE ALL ON FUNCTION public.can_manage_user_accounts() FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.can_manage_user_accounts() FROM anon;
GRANT EXECUTE ON FUNCTION public.can_manage_user_accounts() TO authenticated, service_role;

DROP POLICY IF EXISTS "Admins can update all profiles" ON public.profiles;
CREATE POLICY "Authorized admins can update all profiles"
ON public.profiles
FOR UPDATE
TO authenticated
USING (public.can_manage_user_accounts())
WITH CHECK (public.can_manage_user_accounts());

COMMENT ON FUNCTION public.can_manage_user_accounts() IS
'Allows active Admin-Dir, $Admin, Manager, and IT Admin accounts to perform administrative profile updates.';
