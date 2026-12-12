\set ON_ERROR_STOP on

-- Model the original Supabase migration: pg_trgm starts in public.
CREATE SCHEMA IF NOT EXISTS public;
CREATE SCHEMA IF NOT EXISTS extensions;
CREATE EXTENSION IF NOT EXISTS pg_trgm WITH SCHEMA public;

-- Prove an extension-owned opclass/index survives relocation in place.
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
  index_count integer;
BEGIN
  SELECT n.nspname INTO extension_schema
  FROM pg_extension e JOIN pg_namespace n ON n.oid=e.extnamespace
  WHERE e.extname='pg_trgm';

  IF extension_schema <> 'extensions' THEN
    RAISE EXCEPTION 'FAIL: pg_trgm must be installed in extensions, got %', extension_schema;
  END IF;

  SELECT extrelocatable INTO original_relocatable
  FROM pg_extension WHERE extname='pg_trgm';
  IF original_relocatable IS DISTINCT FROM false THEN
    RAISE EXCEPTION 'FAIL: migration must restore the original non-relocatable flag';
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

  RAISE NOTICE 'PASS: pg_trgm moved to extensions; function relocated and dependent index preserved';
END $$;

DROP TABLE public.pg_trgm_relocation_probe;
