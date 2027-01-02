-- Keep catalogue synchronization trigger functions internal.
-- PostgreSQL checks trigger-function EXECUTE privileges when CREATE TRIGGER
-- is performed; revoking direct RPC execution does not detach or disable
-- already-installed triggers.
REVOKE ALL ON FUNCTION public.sync_division_product_to_marketing_catalogue()
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.sync_estate_to_marketing_catalogue()
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.sync_listing_to_marketing_catalogue()
  FROM PUBLIC, anon, authenticated;
