\set ON_ERROR_STOP on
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
