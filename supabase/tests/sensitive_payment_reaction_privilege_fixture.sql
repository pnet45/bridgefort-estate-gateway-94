-- Disposable-only fixture for sensitive payment/reaction read policies.
\set ON_ERROR_STOP on

CREATE TABLE public.estate_other_payments (
  id uuid PRIMARY KEY,
  estate_id uuid NOT NULL,
  payment_name text NOT NULL,
  amount numeric NOT NULL,
  description text,
  is_active boolean NOT NULL DEFAULT true
);
ALTER TABLE public.estate_other_payments ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Authenticated users can view estate other payments"
  ON public.estate_other_payments FOR SELECT TO authenticated USING (true);
CREATE POLICY estate_other_payments_finance_manage
  ON public.estate_other_payments FOR ALL TO authenticated
  USING (
    public.user_has_permission((SELECT auth.uid()), 'payment.approve')
    OR public.is_global_admin((SELECT auth.uid()))
  )
  WITH CHECK (
    public.user_has_permission((SELECT auth.uid()), 'payment.approve')
    OR public.is_global_admin((SELECT auth.uid()))
  );

CREATE TABLE public.review_reactions (
  id uuid PRIMARY KEY,
  review_id uuid NOT NULL,
  user_id uuid NOT NULL,
  reaction text NOT NULL CHECK (reaction IN ('like','dislike')),
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.review_reactions ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Anyone can view reactions"
  ON public.review_reactions FOR SELECT TO public USING (true);
CREATE POLICY "Authenticated users can react"
  ON public.review_reactions FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users can delete own reactions"
  ON public.review_reactions FOR DELETE TO authenticated
  USING (auth.uid() = user_id);
CREATE POLICY "Users can update own reactions"
  ON public.review_reactions FOR UPDATE TO authenticated
  USING (auth.uid() = user_id);

GRANT ALL ON TABLE public.estate_other_payments, public.review_reactions TO anon, authenticated, service_role;

INSERT INTO public.admin_permission_test_users(user_id, permission)
VALUES ('10000000-0000-0000-0000-000000000001','admin:view_other_payments');

INSERT INTO public.estate_other_payments(id,estate_id,payment_name,amount,description)
VALUES ('20000000-0000-0000-0000-000000000001','30000000-0000-0000-0000-000000000001','Survey Fee',250000,'Test payment configuration');

INSERT INTO public.review_reactions(id,review_id,user_id,reaction)
VALUES
 ('40000000-0000-0000-0000-000000000001','50000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001','like'),
 ('40000000-0000-0000-0000-000000000002','50000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000002','dislike');
