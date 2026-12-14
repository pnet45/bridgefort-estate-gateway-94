\set ON_ERROR_STOP on
-- Seed disposable encrypted-backup rows so the tests prove that even an owner's
-- own recovery material is hidden until the secure workspace is released.
INSERT INTO public.staff_chat_device_backups(
  user_id, device_key_id, public_key_jwk, encrypted_private_key, recovery_iv
) VALUES
  ('10000000-0000-0000-0000-000000000001', 'release-gate-test-staff', '{}'::jsonb, 'ciphertext', 'test-iv'),
  ('10000000-0000-0000-0000-000000000005', 'release-gate-test-admin', '{}'::jsonb, 'ciphertext', 'test-iv')
ON CONFLICT (user_id, device_key_id) DO NOTHING;

-- The database-side release gate must block ordinary staff and Global Admins.
-- No data is inserted; this checks that the schema is installed but unavailable.
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000001', false);

DO $gate_staff$
DECLARE n integer;
BEGIN
  IF private.staff_chat_release_enabled() IS DISTINCT FROM false THEN
    RAISE EXCEPTION 'FAIL: Staff Communications release gate is not closed by default';
  END IF;

  SELECT count(*) INTO n FROM public.staff_chat_conversations;
  IF n <> 0 THEN
    RAISE EXCEPTION 'FAIL: ordinary staff can read conversations while release gate is closed';
  END IF;

  SELECT count(*) INTO n FROM public.staff_chat_device_backups;
  IF n <> 0 THEN
    RAISE EXCEPTION 'FAIL: ordinary staff can read encrypted device backups while release gate is closed';
  END IF;

  UPDATE public.staff_chat_device_backups
  SET encrypted_private_key = 'modified'
  WHERE device_key_id = 'release-gate-test-staff';
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n <> 0 THEN
    RAISE EXCEPTION 'FAIL: ordinary staff can update encrypted device backups while release gate is closed';
  END IF;

  BEGIN
    INSERT INTO public.staff_chat_device_backups(
      user_id, device_key_id, public_key_jwk, encrypted_private_key, recovery_iv
    ) VALUES (
      '10000000-0000-0000-0000-000000000001', 'release-gate-insert-staff', '{}'::jsonb, 'ciphertext', 'test-iv'
    );
    RAISE EXCEPTION 'FAIL: ordinary staff can create encrypted device backups while release gate is closed';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;

  BEGIN
    INSERT INTO public.staff_chat_conversations(kind, created_by)
    VALUES ('direct', '10000000-0000-0000-0000-000000000001');
    RAISE EXCEPTION 'FAIL: ordinary staff can create conversations while release gate is closed';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;

  BEGIN
    PERFORM * FROM public.staff_chat_directory();
    RAISE EXCEPTION 'FAIL: ordinary staff can query the directory while release gate is closed';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;
END
$gate_staff$;

RESET ROLE;
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000005', false);

DO $gate_global_admin$
DECLARE n integer;
BEGIN
  SELECT count(*) INTO n FROM public.staff_chat_conversations;
  IF n <> 0 THEN
    RAISE EXCEPTION 'FAIL: Global Admin can read conversations before release verification';
  END IF;

  SELECT count(*) INTO n FROM public.staff_chat_device_backups;
  IF n <> 0 THEN
    RAISE EXCEPTION 'FAIL: Global Admin can read encrypted device backups before release verification';
  END IF;

  UPDATE public.staff_chat_device_backups
  SET encrypted_private_key = 'modified'
  WHERE device_key_id = 'release-gate-test-admin';
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n <> 0 THEN
    RAISE EXCEPTION 'FAIL: Global Admin can update encrypted device backups before release verification';
  END IF;

  BEGIN
    INSERT INTO public.staff_chat_device_backups(
      user_id, device_key_id, public_key_jwk, encrypted_private_key, recovery_iv
    ) VALUES (
      '10000000-0000-0000-0000-000000000005', 'release-gate-insert-admin', '{}'::jsonb, 'ciphertext', 'test-iv'
    );
    RAISE EXCEPTION 'FAIL: Global Admin can create encrypted device backups before release verification';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;

  BEGIN
    INSERT INTO public.staff_chat_conversations(kind, created_by)
    VALUES ('direct', '10000000-0000-0000-0000-000000000005');
    RAISE EXCEPTION 'FAIL: Global Admin can create conversations before release verification';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;

  BEGIN
    PERFORM * FROM public.staff_chat_directory();
    RAISE EXCEPTION 'FAIL: Global Admin can query the directory before release verification';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;
END
$gate_global_admin$;

RESET ROLE;

-- Remove disposable fixture material after both role-boundary checks.
DELETE FROM public.staff_chat_device_backups
WHERE device_key_id IN ('release-gate-test-staff', 'release-gate-test-admin');

DO $policy_hygiene$
DECLARE n integer;
BEGIN
  SELECT count(*) INTO n
  FROM pg_policies
  WHERE schemaname = 'public'
    AND tablename = 'staff_chat_call_signals'
    AND policyname = 'staff_chat_signals_insert';
  IF n <> 0 THEN
    RAISE EXCEPTION 'FAIL: stale permissive call-signal insert policy remains installed';
  END IF;

  SELECT count(*) INTO n
  FROM pg_policies
  WHERE schemaname = 'public'
    AND tablename = 'staff_chat_devices'
    AND policyname = 'staff_chat_devices_insert'
    AND with_check LIKE '%admin_has_permission%';
  IF n <> 1 THEN
    RAISE EXCEPTION 'FAIL: device registration policy does not require staff-chat permission';
  END IF;
END
$policy_hygiene$;

-- Prove a signed-in account without the staff-chat permission cannot enroll a
-- device even when the release flag is temporarily enabled in this disposable DB.
UPDATE public.staff_chat_release_control
SET secure_workspace_verified = true
WHERE singleton = true;

SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000005', false);

DO $authorized_release_status$
BEGIN
  IF public.staff_chat_release_status() IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'FAIL: authorized Global Admin cannot see the enabled release status';
  END IF;
END
$authorized_release_status$;

RESET ROLE;
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000012', false);

DO $non_staff_device$
BEGIN
  IF public.staff_chat_release_status() IS DISTINCT FROM false THEN
    RAISE EXCEPTION 'FAIL: account without Staff Communications permission sees release as enabled';
  END IF;

  BEGIN
    INSERT INTO public.staff_chat_devices(user_id, device_key_id, device_label, public_key_jwk)
    VALUES (
      '10000000-0000-0000-0000-000000000012',
      'release-gate-non-staff',
      'Test device',
      '{"kty":"EC","crv":"P-256","x":"AA","y":"AA"}'::jsonb
    );
    RAISE EXCEPTION 'FAIL: authenticated non-staff account can register a Staff Communications device';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;
END
$non_staff_device$;

RESET ROLE;
UPDATE public.staff_chat_release_control
SET secure_workspace_verified = false
WHERE singleton = true;
