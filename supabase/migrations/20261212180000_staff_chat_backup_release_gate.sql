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

-- Remove the older permissive signal-insert policy left behind by the initial
-- migration. Its missing lower expiry bound could otherwise admit expired
-- call signals because PostgreSQL combines permissive policies with OR.
DROP POLICY IF EXISTS staff_chat_signals_insert ON public.staff_chat_call_signals;

-- Device registration is restricted to authorized staff as well as the
-- release gate; authenticated non-staff accounts cannot enroll devices.
DROP POLICY IF EXISTS staff_chat_devices_select ON public.staff_chat_devices;
CREATE POLICY staff_chat_devices_select ON public.staff_chat_devices
FOR SELECT TO authenticated USING (
  private.staff_chat_release_enabled()
  AND public.admin_has_permission('admin:staff_chat', (SELECT auth.uid()))
  AND (user_id = (SELECT auth.uid()) OR private.staff_chat_can_view_user_devices(user_id))
);

DROP POLICY IF EXISTS staff_chat_devices_insert ON public.staff_chat_devices;
CREATE POLICY staff_chat_devices_insert ON public.staff_chat_devices
FOR INSERT TO authenticated WITH CHECK (
  private.staff_chat_release_enabled()
  AND public.admin_has_permission('admin:staff_chat', (SELECT auth.uid()))
  AND user_id = (SELECT auth.uid())
  AND revoked_at IS NULL
);

DROP POLICY IF EXISTS staff_chat_devices_update ON public.staff_chat_devices;
CREATE POLICY staff_chat_devices_update ON public.staff_chat_devices
FOR UPDATE TO authenticated
USING (
  private.staff_chat_release_enabled()
  AND public.admin_has_permission('admin:staff_chat', (SELECT auth.uid()))
  AND user_id = (SELECT auth.uid())
)
WITH CHECK (
  private.staff_chat_release_enabled()
  AND public.admin_has_permission('admin:staff_chat', (SELECT auth.uid()))
  AND user_id = (SELECT auth.uid())
);
