-- Keep pg_trgm's extension-owned functions and operator classes out of
-- the exposed public API schema. The extension is relocatable in this
-- project; existing extension objects and dependencies move together.
CREATE SCHEMA IF NOT EXISTS extensions;

DO $$
DECLARE
  current_schema text;
BEGIN
  SELECT n.nspname
    INTO current_schema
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

    IF NOT EXISTS (
      SELECT 1 FROM pg_extension
      WHERE extname = 'pg_trgm' AND extrelocatable IS TRUE
    ) THEN
      RAISE EXCEPTION 'pg_trgm is not marked relocatable; manual migration is required';
    END IF;

    ALTER EXTENSION pg_trgm SET SCHEMA extensions;
  END IF;
END
$$;
