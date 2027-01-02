-- Structured campaign attribution and reusable CRM lead segments.
ALTER TABLE public.crm_leads
  ADD COLUMN IF NOT EXISTS campaign_id text,
  ADD COLUMN IF NOT EXISTS campaign_name text,
  ADD COLUMN IF NOT EXISTS utm_source text,
  ADD COLUMN IF NOT EXISTS utm_medium text,
  ADD COLUMN IF NOT EXISTS utm_campaign text,
  ADD COLUMN IF NOT EXISTS utm_content text,
  ADD COLUMN IF NOT EXISTS utm_term text,
  ADD COLUMN IF NOT EXISTS landing_page text,
  ADD COLUMN IF NOT EXISTS referrer_url text;

CREATE INDEX IF NOT EXISTS idx_crm_leads_campaign_id
  ON public.crm_leads (campaign_id) WHERE campaign_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_crm_leads_utm_campaign
  ON public.crm_leads (utm_campaign) WHERE utm_campaign IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.crm_saved_segments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (length(btrim(name)) BETWEEN 2 AND 100),
  description text,
  filters jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  is_shared boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT crm_saved_segments_filters_object CHECK (jsonb_typeof(filters) = 'object')
);

CREATE INDEX IF NOT EXISTS idx_crm_saved_segments_created_by
  ON public.crm_saved_segments (created_by, updated_at DESC);

ALTER TABLE public.crm_saved_segments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS crm_saved_segments_read ON public.crm_saved_segments;
CREATE POLICY crm_saved_segments_read ON public.crm_saved_segments
  FOR SELECT TO authenticated
  USING (is_crm_operator(auth.uid()) AND (created_by = auth.uid() OR is_shared OR user_has_permission(auth.uid(), 'admin:all')));

DROP POLICY IF EXISTS crm_saved_segments_insert ON public.crm_saved_segments;
CREATE POLICY crm_saved_segments_insert ON public.crm_saved_segments
  FOR INSERT TO authenticated
  WITH CHECK (is_crm_operator(auth.uid()) AND created_by = auth.uid());

DROP POLICY IF EXISTS crm_saved_segments_update ON public.crm_saved_segments;
CREATE POLICY crm_saved_segments_update ON public.crm_saved_segments
  FOR UPDATE TO authenticated
  USING (is_crm_operator(auth.uid()) AND (created_by = auth.uid() OR user_has_permission(auth.uid(), 'admin:all')))
  WITH CHECK (is_crm_operator(auth.uid()) AND (created_by = auth.uid() OR user_has_permission(auth.uid(), 'admin:all')));

DROP POLICY IF EXISTS crm_saved_segments_delete ON public.crm_saved_segments;
CREATE POLICY crm_saved_segments_delete ON public.crm_saved_segments
  FOR DELETE TO authenticated
  USING (is_crm_operator(auth.uid()) AND (created_by = auth.uid() OR user_has_permission(auth.uid(), 'admin:all')));

GRANT SELECT, INSERT, UPDATE, DELETE ON public.crm_saved_segments TO authenticated;
COMMENT ON TABLE public.crm_saved_segments IS 'Reusable, permission-scoped CRM lead filter definitions. Filters are validated by the CRM UI and applied only to crm_leads.';
COMMENT ON COLUMN public.crm_leads.campaign_id IS 'Stable identifier for the marketing campaign that generated the lead, when known.';
COMMENT ON COLUMN public.crm_leads.utm_campaign IS 'Campaign attribution captured from the incoming UTM parameters.';
