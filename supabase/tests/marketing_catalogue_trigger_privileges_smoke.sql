\set ON_ERROR_STOP on

-- Disposable PostgreSQL fixture. The migration is applied after trigger creation
-- to prove that revoking RPC execution leaves installed triggers operational.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='anon') THEN CREATE ROLE anon NOLOGIN; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN CREATE ROLE authenticated NOLOGIN; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='service_role') THEN CREATE ROLE service_role NOLOGIN; END IF;
END $$;

GRANT USAGE ON SCHEMA public TO anon;

CREATE TABLE public.marketing_catalogue (
  source_table text NOT NULL,
  source_id uuid NOT NULL,
  title text NOT NULL,
  PRIMARY KEY (source_table, source_id)
);
CREATE TABLE public.division_marketing_products (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), title text NOT NULL);
CREATE TABLE public.estates (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), title text NOT NULL);
CREATE TABLE public.listings (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), title text NOT NULL);

CREATE OR REPLACE FUNCTION public.sync_division_product_to_marketing_catalogue()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $$
BEGIN
  INSERT INTO public.marketing_catalogue(source_table,source_id,title)
  VALUES ('division_marketing_products',NEW.id,NEW.title)
  ON CONFLICT (source_table,source_id) DO UPDATE SET title=EXCLUDED.title;
  RETURN NEW;
END $$;
CREATE OR REPLACE FUNCTION public.sync_estate_to_marketing_catalogue()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $$
BEGIN
  INSERT INTO public.marketing_catalogue(source_table,source_id,title)
  VALUES ('estate',NEW.id,NEW.title)
  ON CONFLICT (source_table,source_id) DO UPDATE SET title=EXCLUDED.title;
  RETURN NEW;
END $$;
CREATE OR REPLACE FUNCTION public.sync_listing_to_marketing_catalogue()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $$
BEGIN
  INSERT INTO public.marketing_catalogue(source_table,source_id,title)
  VALUES ('listings',NEW.id,NEW.title)
  ON CONFLICT (source_table,source_id) DO UPDATE SET title=EXCLUDED.title;
  RETURN NEW;
END $$;

CREATE TRIGGER division_product_catalogue_sync
AFTER INSERT OR UPDATE ON public.division_marketing_products
FOR EACH ROW EXECUTE FUNCTION public.sync_division_product_to_marketing_catalogue();
CREATE TRIGGER estate_catalogue_sync
AFTER INSERT OR UPDATE ON public.estates
FOR EACH ROW EXECUTE FUNCTION public.sync_estate_to_marketing_catalogue();
CREATE TRIGGER listing_catalogue_sync
AFTER INSERT OR UPDATE ON public.listings
FOR EACH ROW EXECUTE FUNCTION public.sync_listing_to_marketing_catalogue();

GRANT INSERT, UPDATE ON public.division_marketing_products, public.estates, public.listings TO anon;
GRANT EXECUTE ON FUNCTION public.sync_division_product_to_marketing_catalogue() TO service_role;
GRANT EXECUTE ON FUNCTION public.sync_estate_to_marketing_catalogue() TO service_role;
GRANT EXECUTE ON FUNCTION public.sync_listing_to_marketing_catalogue() TO service_role;

\ir ../migrations/20270102160000_restrict_marketing_catalogue_trigger_rpcs.sql

DO $$
DECLARE
  fn regprocedure;
  source_table text;
  trigger_name text;
BEGIN
  FOREACH fn IN ARRAY ARRAY[
    'public.sync_division_product_to_marketing_catalogue()'::regprocedure,
    'public.sync_estate_to_marketing_catalogue()'::regprocedure,
    'public.sync_listing_to_marketing_catalogue()'::regprocedure
  ] LOOP
    IF has_function_privilege('anon', fn, 'EXECUTE') THEN
      RAISE EXCEPTION 'FAIL: anon can execute %', fn;
    END IF;
    IF has_function_privilege('authenticated', fn, 'EXECUTE') THEN
      RAISE EXCEPTION 'FAIL: authenticated can execute %', fn;
    END IF;
    IF NOT has_function_privilege('service_role', fn, 'EXECUTE') THEN
      RAISE EXCEPTION 'FAIL: service_role lost execute on %', fn;
    END IF;
  END LOOP;

  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname='division_product_catalogue_sync' AND NOT tgisinternal)
    OR NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname='estate_catalogue_sync' AND NOT tgisinternal)
    OR NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname='listing_catalogue_sync' AND NOT tgisinternal) THEN
    RAISE EXCEPTION 'FAIL: one or more catalogue synchronization triggers are missing';
  END IF;
END $$;

-- A role with source-table INSERT but no function EXECUTE must still cause
-- the already-created SECURITY DEFINER trigger to run successfully.
SET ROLE anon;
INSERT INTO public.division_marketing_products(title) VALUES ('Division trigger smoke');
INSERT INTO public.estates(title) VALUES ('Estate trigger smoke');
INSERT INTO public.listings(title) VALUES ('Listing trigger smoke');
RESET ROLE;

DO $$
BEGIN
  IF (SELECT count(*) FROM public.marketing_catalogue) <> 3 THEN
    RAISE EXCEPTION 'FAIL: catalogue sync triggers did not run after RPC execute revocation';
  END IF;
  RAISE NOTICE 'PASS: direct anon/authenticated RPC execution revoked; service_role retained; all three catalogue triggers still operate';
END $$;
