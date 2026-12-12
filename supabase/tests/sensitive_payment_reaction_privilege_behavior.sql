\set ON_ERROR_STOP on

DO $$
BEGIN
  IF has_table_privilege('anon','public.estate_other_payments','SELECT') THEN
    RAISE EXCEPTION 'FAIL: anon can SELECT estate_other_payments';
  END IF;
  IF has_table_privilege('anon','public.review_reactions','SELECT') THEN
    RAISE EXCEPTION 'FAIL: anon can SELECT review_reactions';
  END IF;
  IF NOT has_table_privilege('authenticated','public.estate_other_payments','SELECT')
     OR NOT has_table_privilege('authenticated','public.review_reactions','SELECT') THEN
    RAISE EXCEPTION 'FAIL: authenticated lost required SELECT privileges';
  END IF;
  IF EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname='public' AND tablename='review_reactions'
      AND cmd='SELECT' AND 'public'=ANY(roles)
  ) THEN
    RAISE EXCEPTION 'FAIL: public SELECT policy remains on review_reactions';
  END IF;
END $$;

BEGIN;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000001',true);
DO $$
DECLARE visible_count integer;
BEGIN
  SELECT count(*) INTO visible_count FROM public.estate_other_payments;
  IF visible_count <> 1 THEN RAISE EXCEPTION 'FAIL: authorised payment-settings admin cannot read payment rows'; END IF;
  SELECT count(*) INTO visible_count FROM public.review_reactions;
  IF visible_count <> 1 THEN RAISE EXCEPTION 'FAIL: user can read reactions belonging to another user'; END IF;
END $$;

SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000002',true);
DO $$
DECLARE visible_count integer;
BEGIN
  SELECT count(*) INTO visible_count FROM public.estate_other_payments;
  IF visible_count <> 0 THEN RAISE EXCEPTION 'FAIL: non-admin can read estate payment configuration'; END IF;
  SELECT count(*) INTO visible_count FROM public.review_reactions;
  IF visible_count <> 1 THEN RAISE EXCEPTION 'FAIL: user cannot read own reaction or can read another user reaction'; END IF;
END $$;
ROLLBACK;

\echo 'PASS: payment configuration is permission-gated; reaction rows are visible only to their owner';
