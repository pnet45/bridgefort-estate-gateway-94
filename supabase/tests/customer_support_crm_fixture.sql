-- Disposable CRM fixture for the support-ticket to CRM integration test.
\set ON_ERROR_STOP on
CREATE TABLE IF NOT EXISTS public.profiles (
  id uuid PRIMARY KEY,
  first_name text,
  last_name text,
  profile_picture_url text
);
INSERT INTO public.profiles(id, first_name, last_name, profile_picture_url)
SELECT id, 'Support', right(id::text, 2), NULL
FROM auth.users
ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.crm_leads (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  customer_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS public.service_journeys (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  lead_id uuid REFERENCES public.crm_leads(id) ON DELETE SET NULL,
  service_type text NOT NULL CHECK (service_type IN ('PROPERTY','INSPECTION','TRAVEL','AGROVEST','TRAINING','WEALTH_CONSULTATION','GENERAL_ENQUIRY')),
  status text NOT NULL DEFAULT 'NEW',
  priority text NOT NULL DEFAULT 'NORMAL' CHECK (priority IN ('LOW','NORMAL','HIGH','URGENT')),
  source text,
  assigned_to uuid,
  source_record_type text,
  source_record_id uuid,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS public.crm_activities (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  lead_id uuid REFERENCES public.crm_leads(id) ON DELETE CASCADE,
  journey_id uuid REFERENCES public.service_journeys(id) ON DELETE CASCADE,
  activity_type text NOT NULL,
  subject text,
  notes text,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO public.crm_leads(id,name,customer_id)
VALUES ('40000000-0000-0000-0000-000000000001','Existing CRM customer', '10000000-0000-0000-0000-000000000001')
ON CONFLICT (id) DO NOTHING;

GRANT SELECT ON public.crm_leads, public.service_journeys, public.crm_activities TO authenticated;
ALTER TABLE public.service_journeys ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS customer_support_test_journey_read ON public.service_journeys;
CREATE POLICY customer_support_test_journey_read ON public.service_journeys
  FOR SELECT TO authenticated
  USING (customer_id = auth.uid() OR assigned_to = auth.uid());
ALTER TABLE public.crm_activities ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS customer_support_test_activity_read ON public.crm_activities;
CREATE POLICY customer_support_test_activity_read ON public.crm_activities
  FOR SELECT TO authenticated
  USING (created_by = auth.uid());
