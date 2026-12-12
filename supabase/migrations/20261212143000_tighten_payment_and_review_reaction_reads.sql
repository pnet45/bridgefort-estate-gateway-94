-- Keep internal payment configuration and review-reaction rows behind their
-- intended authorization boundary. The UI reads payment configuration only
-- from the permission-gated Admin Console, and review reactions are queried
-- by the signed-in user for that user's own reaction state.
DROP POLICY IF EXISTS "Authenticated users can view estate other payments"
  ON public.estate_other_payments;
CREATE POLICY "Authorised admins can view estate other payments"
  ON public.estate_other_payments
  FOR SELECT TO authenticated
  USING (
    public.user_has_permission((SELECT auth.uid()), 'admin:view_other_payments')
    OR public.is_global_admin((SELECT auth.uid()))
  );

REVOKE ALL ON TABLE public.estate_other_payments FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.estate_other_payments TO authenticated;

DROP POLICY IF EXISTS "Anyone can view reactions" ON public.review_reactions;
CREATE POLICY "Users can view own reactions"
  ON public.review_reactions
  FOR SELECT TO authenticated
  USING (auth.uid() = user_id);

REVOKE ALL ON TABLE public.review_reactions FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.review_reactions TO authenticated;
