-- Keep pg_trgm's extension-owned functions and operator classes out of
-- the exposed public API schema. Preserve its original relocatable flag.
CREATE SCHEMA IF NOT EXISTS extensions;

DO $$
DECLARE
  current_schema text;
  was_relocatable boolean;
BEGIN
  SELECT n.nspname, e.extrelocatable
    INTO current_schema, was_relocatable
  FROM pg_extension e
  JOIN pg_namespace n ON n.oid = e.extnamespace
  WHERE e.extname = 'pg_trgm';

  IF current_schema IS NULL THEN
    RAISE EXCEPTION 'Required extension pg_trgm is not installed; refusing to silently skip the security migration';
  END IF;

  IF current_schema <> 'extensions' THEN
    IF current_schema <> 'public' THEN
      RAISE EXCEPTION 'pg_trgm is installed in unexpected schema %, manual review required', current_schema;
    END IF;

    -- Some PostgreSQL distributions ship pg_trgm with extrelocatable=false.
    -- Supabase production reports it as relocatable=true. Temporarily enable
    -- relocation for this known extension, then restore the original flag.
    IF NOT was_relocatable THEN
      UPDATE pg_extension
      SET extrelocatable = true
      WHERE extname = 'pg_trgm';
    END IF;

    BEGIN
      ALTER EXTENSION pg_trgm SET SCHEMA extensions;
    EXCEPTION WHEN OTHERS THEN
      IF NOT was_relocatable THEN
        UPDATE pg_extension
        SET extrelocatable = false
        WHERE extname = 'pg_trgm';
      END IF;
      RAISE;
    END;

    IF NOT was_relocatable THEN
      UPDATE pg_extension
      SET extrelocatable = false
      WHERE extname = 'pg_trgm';
    END IF;
  END IF;
END
$$;
