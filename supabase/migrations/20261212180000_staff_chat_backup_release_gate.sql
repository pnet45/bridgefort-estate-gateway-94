-- Keep encrypted device-recovery backups inaccessible until Staff Communications
-- has passed independent cryptographic review and explicit rollout verification.
DROP POLICY IF EXISTS staff_chat_device_backups_select_own ON public.staff_chat_device_backups;
CREATE POLICY staff_chat_device_backups_select_own
ON public.staff_chat_device_backups
FOR SELECT TO authenticated
USING (
  private.staff_chat_release_enabled()
  AND user_id = (SELECT auth.uid())
  AND public.admin_has_permission('admin:staff_chat', (SELECT auth.uid()))
);

DROP POLICY IF EXISTS staff_chat_device_backups_insert_own ON public.staff_chat_device_backups;
CREATE POLICY staff_chat_device_backups_insert_own
ON public.staff_chat_device_backups
FOR INSERT TO authenticated
WITH CHECK (
  private.staff_chat_release_enabled()
  AND user_id = (SELECT auth.uid())
  AND public.admin_has_permission('admin:staff_chat', (SELECT auth.uid()))
);

DROP POLICY IF EXISTS staff_chat_device_backups_update_own ON public.staff_chat_device_backups;
CREATE POLICY staff_chat_device_backups_update_own
ON public.staff_chat_device_backups
FOR UPDATE TO authenticated
USING (
  private.staff_chat_release_enabled()
  AND user_id = (SELECT auth.uid())
  AND public.admin_has_permission('admin:staff_chat', (SELECT auth.uid()))
)
WITH CHECK (
  private.staff_chat_release_enabled()
  AND user_id = (SELECT auth.uid())
  AND public.admin_has_permission('admin:staff_chat', (SELECT auth.uid()))
);
