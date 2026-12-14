-- Expose a minimal, permission-scoped release status to the authenticated
-- client. The database release control remains the single source of truth and
-- the same flag is enforced by every Staff Communications RLS policy.
CREATE OR REPLACE FUNCTION public.staff_chat_release_status()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
  SELECT COALESCE(
    (SELECT auth.uid()) IS NOT NULL
    AND private.staff_chat_release_enabled()
    AND public.admin_has_permission('admin:staff_chat', (SELECT auth.uid())),
    false
  );
$function$;

REVOKE ALL ON FUNCTION public.staff_chat_release_status() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.staff_chat_release_status() TO authenticated;
