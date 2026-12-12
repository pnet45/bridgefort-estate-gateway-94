\set ON_ERROR_STOP on

-- Build the probe BEFORE relocation so its extension-owned operator class and
-- dependent index prove that ALTER EXTENSION preserves existing dependencies.
CREATE SCHEMA IF NOT EXISTS extensions;
CREATE EXTENSION IF NOT EXISTS pg_trgm WITH SCHEMA public;

CREATE TEMP TABLE pg_trgm_original_metadata AS
SELECT extrelocatable AS was_relocatable
FROM pg_extension
WHERE extname = 'pg_trgm';

CREATE TABLE public.pg_trgm_relocation_probe (content text NOT NULL);
CREATE INDEX pg_trgm_relocation_probe_idx
  ON public.pg_trgm_relocation_probe USING gin (content public.gin_trgm_ops);
INSERT INTO public.pg_trgm_relocation_probe(content)
VALUES ('bridgefort search integrity'), ('property discovery');

\i supabase/migrations/20261212090000_relocate_pg_trgm_to_extensions.sql

DO $$
DECLARE
  extension_schema text;
  original_relocatable boolean;
  current_relocatable boolean;
  index_count integer;
BEGIN
  SELECT n.nspname, e.extrelocatable
    INTO extension_schema, current_relocatable
  FROM pg_extension e JOIN pg_namespace n ON n.oid=e.extnamespace
  WHERE e.extname='pg_trgm';

  SELECT was_relocatable INTO original_relocatable
  FROM pg_trgm_original_metadata;

  IF extension_schema <> 'extensions' THEN
    RAISE EXCEPTION 'FAIL: pg_trgm must be installed in extensions, got %', extension_schema;
  END IF;

  IF current_relocatable IS DISTINCT FROM original_relocatable THEN
    RAISE EXCEPTION 'FAIL: migration did not restore original extrelocatable flag (before %, after %)',
      original_relocatable, current_relocatable;
  END IF;

  IF to_regprocedure('public.similarity(text,text)') IS NOT NULL THEN
    RAISE EXCEPTION 'FAIL: similarity remains exposed in public';
  END IF;
  IF to_regprocedure('extensions.similarity(text,text)') IS NULL THEN
    RAISE EXCEPTION 'FAIL: similarity function is missing from extensions';
  END IF;

  SELECT count(*) INTO index_count
  FROM pg_indexes
  WHERE schemaname='public' AND indexname='pg_trgm_relocation_probe_idx';
  IF index_count <> 1 THEN
    RAISE EXCEPTION 'FAIL: existing trigram index was not preserved';
  END IF;

  IF extensions.similarity('bridgefort','bridgefort') < 0.99 THEN
    RAISE EXCEPTION 'FAIL: relocated similarity function did not execute correctly';
  END IF;

  RAISE NOTICE 'PASS: pg_trgm moved to extensions; original metadata, function and dependent index preserved';
END $$;

DROP TABLE public.pg_trgm_relocation_probe;
