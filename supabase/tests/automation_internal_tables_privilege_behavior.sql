\set ON_ERROR_STOP on
DO $$
DECLARE
  table_name text;
  api_role text;
  privilege_name text;
BEGIN
  FOREACH table_name IN ARRAY ARRAY['automation_secrets','inactive_account_reminders'] LOOP
    IF NOT (SELECT c.relrowsecurity FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
            WHERE n.nspname='public' AND c.relname=table_name) THEN
      RAISE EXCEPTION 'FAIL: RLS is not enabled on public.%', table_name;
    END IF;

    IF EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename=table_name) THEN
      RAISE EXCEPTION 'FAIL: internal automation table public.% unexpectedly has client-facing policies', table_name;
    END IF;

    FOREACH api_role IN ARRAY ARRAY['anon','authenticated'] LOOP
      FOREACH privilege_name IN ARRAY ARRAY['SELECT','INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER'] LOOP
        IF has_table_privilege(api_role, format('public.%I', table_name), privilege_name) THEN
          RAISE EXCEPTION 'FAIL: % retains % on public.%', api_role, privilege_name, table_name;
        END IF;
      END LOOP;
    END LOOP;

    FOREACH privilege_name IN ARRAY ARRAY['SELECT','INSERT','UPDATE','DELETE'] LOOP
      IF NOT has_table_privilege('service_role', format('public.%I', table_name), privilege_name) THEN
        RAISE EXCEPTION 'FAIL: service_role lost required % on public.%', privilege_name, table_name;
      END IF;
    END LOOP;
  END LOOP;

  RAISE NOTICE 'PASS: internal automation tables are inaccessible to anon/authenticated and remain available to service_role';
END $$;
