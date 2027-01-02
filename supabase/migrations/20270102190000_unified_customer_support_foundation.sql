-- Expand the existing support-ticket system into department-scoped customer support.
-- Additive only: preserve historical tickets, message history and current IT workflows.
ALTER TABLE public.support_tickets
  ADD COLUMN IF NOT EXISTS department text NOT NULL DEFAULT 'it',
  ADD COLUMN IF NOT EXISTS source text NOT NULL DEFAULT 'client_portal',
  ADD COLUMN IF NOT EXISTS sla_due_at timestamptz,
  ADD COLUMN IF NOT EXISTS first_response_at timestamptz,
  ADD COLUMN IF NOT EXISTS closed_at timestamptz,
  ADD COLUMN IF NOT EXISTS crm_lead_id uuid REFERENCES public.crm_leads(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS service_journey_id uuid REFERENCES public.service_journeys(id) ON DELETE SET NULL;

-- Preserve historical rows as IT tickets without firing the updated_at trigger.
-- New tickets default to Customer Service; technical help is routed to IT.
ALTER TABLE public.support_tickets ALTER COLUMN department SET DEFAULT 'customer_service';

ALTER TABLE public.support_tickets
  DROP CONSTRAINT IF EXISTS support_tickets_department_check,
  ADD CONSTRAINT support_tickets_department_check
    CHECK (department IN ('it','customer_service','sales','accounts','legal','operations','general')),
  DROP CONSTRAINT IF EXISTS support_tickets_source_check,
  ADD CONSTRAINT support_tickets_source_check
    CHECK (source IN ('client_portal','website','email','phone','whatsapp','staff_created'));

CREATE INDEX IF NOT EXISTS support_tickets_department_status_created_idx
  ON public.support_tickets (department, status, created_at DESC);
CREATE INDEX IF NOT EXISTS support_tickets_crm_lead_idx ON public.support_tickets (crm_lead_id) WHERE crm_lead_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS support_tickets_service_journey_idx ON public.support_tickets (service_journey_id) WHERE service_journey_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS support_tickets_sla_due_idx
  ON public.support_tickets (sla_due_at)
  WHERE status NOT IN ('resolved','closed');

CREATE OR REPLACE FUNCTION public.is_support_department_admin(_user_id uuid, _department text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(_user_id = auth.uid(), false)
    AND (
      COALESCE(public.is_global_admin(_user_id), false)
      OR EXISTS (
        SELECT 1
        FROM public.admin_roles ar
        WHERE ar.user_id = _user_id
          AND (ar.expires_at IS NULL OR ar.expires_at > now())
          AND (
            ar.role_name IN ('admin_dir','super_admin','admin')
            OR (_department = 'it' AND ar.role_name = 'admin_it')
            OR (_department = 'customer_service' AND ar.role_name = 'admin_cs')
            OR (_department = 'sales' AND ar.role_name = 'admin_sales')
            OR (_department = 'accounts' AND ar.role_name = 'admin_acct')
            OR (_department = 'legal' AND ar.role_name = 'admin_legal')
            OR (_department = 'operations' AND ar.role_name = 'admin_adm')
            OR (_department = 'general' AND ar.role_name IN ('admin_dir','super_admin','admin'))
          )
      )
    );
$$;
REVOKE ALL ON FUNCTION public.is_support_department_admin(uuid,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_support_department_admin(uuid,text) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.route_support_ticket_and_set_sla()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  -- Preserve the existing IT help path while routing general enquiries and
  -- complaints to the Customer Service queue by default.
  IF NEW.category = 'help' AND NEW.department = 'customer_service' THEN
    NEW.department := 'it';
  END IF;

  -- Requesters cannot self-assign an urgent SLA; authorised staff may set priority.
  IF NOT public.is_support_department_admin(NEW.requester_id, NEW.department) THEN
    NEW.priority := 'normal';
  END IF;

  IF NEW.ticket_number LIKE 'BF-IT-%' AND NEW.department <> 'it' THEN
    NEW.ticket_number := regexp_replace(NEW.ticket_number, '^BF-IT-', 'BF-CS-');
  ELSIF NEW.ticket_number LIKE 'BF-CS-%' AND NEW.department = 'it' THEN
    NEW.ticket_number := regexp_replace(NEW.ticket_number, '^BF-CS-', 'BF-IT-');
  END IF;

  IF NEW.sla_due_at IS NULL THEN
    NEW.sla_due_at := now() + CASE NEW.priority
      WHEN 'urgent' THEN interval '4 hours'
      WHEN 'high' THEN interval '8 hours'
      WHEN 'normal' THEN interval '24 hours'
      ELSE interval '72 hours'
    END;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.route_support_ticket_and_set_sla() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS support_ticket_route_and_sla ON public.support_tickets;
CREATE TRIGGER support_ticket_route_and_sla
  BEFORE INSERT ON public.support_tickets
  FOR EACH ROW EXECUTE FUNCTION public.route_support_ticket_and_set_sla();

CREATE OR REPLACE FUNCTION public.set_support_ticket_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.updated_at := now();
  IF NEW.status IN ('resolved', 'closed') THEN
    IF OLD.status NOT IN ('resolved', 'closed') THEN NEW.resolved_at := now(); END IF;
    IF NEW.status = 'closed' AND OLD.status <> 'closed' THEN NEW.closed_at := now(); END IF;
  ELSE
    NEW.resolved_at := NULL;
    NEW.closed_at := NULL;
  END IF;
  RETURN NEW;
END;
$$;

DROP POLICY IF EXISTS support_tickets_read_own_or_it ON public.support_tickets;
DROP POLICY IF EXISTS support_tickets_update_it_only ON public.support_tickets;
DROP POLICY IF EXISTS support_tickets_read_own_or_department_staff ON public.support_tickets;
CREATE POLICY support_tickets_read_own_or_department_staff
  ON public.support_tickets FOR SELECT TO authenticated
  USING (
    requester_id = (select auth.uid())
    OR public.is_support_department_admin((select auth.uid()), department)
  );
CREATE POLICY support_tickets_update_department_staff
  ON public.support_tickets FOR UPDATE TO authenticated
  USING (public.is_support_department_admin((select auth.uid()), department))
  WITH CHECK (public.is_support_department_admin((select auth.uid()), department));

DROP POLICY IF EXISTS support_ticket_messages_read_visible ON public.support_ticket_messages;
CREATE POLICY support_ticket_messages_read_visible
  ON public.support_ticket_messages FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.support_tickets t
      WHERE t.id = support_ticket_messages.ticket_id
        AND public.is_support_department_admin((select auth.uid()), t.department)
    )
    OR (
      is_internal = false
      AND EXISTS (
        SELECT 1 FROM public.support_tickets t
        WHERE t.id = support_ticket_messages.ticket_id
          AND t.requester_id = (select auth.uid())
      )
    )
  );

DROP POLICY IF EXISTS support_ticket_messages_create_visible ON public.support_ticket_messages;
CREATE POLICY support_ticket_messages_create_visible
  ON public.support_ticket_messages FOR INSERT TO authenticated
  WITH CHECK (
    author_id = (select auth.uid())
    AND (
      EXISTS (
        SELECT 1 FROM public.support_tickets t
        WHERE t.id = support_ticket_messages.ticket_id
          AND public.is_support_department_admin((select auth.uid()), t.department)
      )
      OR (
        is_internal = false
        AND EXISTS (
          SELECT 1 FROM public.support_tickets t
          WHERE t.id = support_ticket_messages.ticket_id
            AND t.requester_id = (select auth.uid())
        )
      )
    )
  );

-- Record the first public response from the ticket's authorised department.
CREATE OR REPLACE FUNCTION public.record_support_ticket_first_response()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.is_internal = false AND EXISTS (
    SELECT 1 FROM public.support_tickets t
    WHERE t.id = NEW.ticket_id
      AND public.is_support_department_admin(NEW.author_id, t.department)
  ) THEN
    UPDATE public.support_tickets
    SET first_response_at = COALESCE(first_response_at, NEW.created_at)
    WHERE id = NEW.ticket_id;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.record_support_ticket_first_response() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS support_ticket_first_public_response ON public.support_ticket_messages;
CREATE TRIGGER support_ticket_first_public_response
  AFTER INSERT ON public.support_ticket_messages
  FOR EACH ROW EXECUTE FUNCTION public.record_support_ticket_first_response();

-- Create a linked CRM service journey for every new support ticket.
-- Existing customer and lead records are reused; no duplicate CRM leads are created.
CREATE OR REPLACE FUNCTION public.sync_support_ticket_to_crm()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_customer_id uuid;
  v_lead_id uuid;
  v_journey_id uuid;
BEGIN
  SELECT p.id INTO v_customer_id
  FROM public.profiles p
  WHERE p.id = NEW.requester_id
  LIMIT 1;

  IF v_customer_id IS NOT NULL THEN
    SELECT l.id INTO v_lead_id
    FROM public.crm_leads l
    WHERE l.customer_id = v_customer_id
    ORDER BY l.updated_at DESC, l.created_at DESC
    LIMIT 1;
  END IF;

  INSERT INTO public.service_journeys (
    customer_id, lead_id, service_type, status, priority, source,
    assigned_to, source_record_type, source_record_id, notes
  )
  VALUES (
    v_customer_id, v_lead_id, 'GENERAL_ENQUIRY', 'NEW', upper(NEW.priority),
    'SUPPORT_TICKET', NEW.assigned_to, 'support_ticket', NEW.id,
    concat('Ticket ', NEW.ticket_number, ': ', NEW.subject)
  )
  RETURNING id INTO v_journey_id;

  INSERT INTO public.crm_activities (
    lead_id, journey_id, activity_type, subject, notes, created_by
  )
  VALUES (
    v_lead_id, v_journey_id, 'SUPPORT_TICKET_CREATED',
    NEW.subject, NEW.description, NEW.requester_id
  );

  UPDATE public.support_tickets
  SET crm_lead_id = v_lead_id, service_journey_id = v_journey_id
  WHERE id = NEW.id;

  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.sync_support_ticket_to_crm() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS support_ticket_sync_to_crm ON public.support_tickets;
CREATE TRIGGER support_ticket_sync_to_crm
  AFTER INSERT ON public.support_tickets
  FOR EACH ROW EXECUTE FUNCTION public.sync_support_ticket_to_crm();

-- Keep the linked CRM journey and customer timeline in sync with support triage.
CREATE OR REPLACE FUNCTION public.sync_support_ticket_status_to_crm()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.service_journey_id IS NOT NULL THEN
    UPDATE public.service_journeys
    SET status = CASE NEW.status
          WHEN 'open' THEN 'NEW'
          WHEN 'in_progress' THEN 'IN_PROGRESS'
          WHEN 'waiting_on_user' THEN 'WAITING_FOR_CLIENT'
          WHEN 'resolved' THEN 'COMPLETED'
          WHEN 'closed' THEN 'CLOSED'
          ELSE status
        END,
        priority = upper(NEW.priority),
        assigned_to = NEW.assigned_to,
        updated_at = now()
    WHERE id = NEW.service_journey_id;
  END IF;

  IF NEW.status IS DISTINCT FROM OLD.status THEN
    INSERT INTO public.crm_activities (
      lead_id, journey_id, activity_type, subject, notes, created_by
    )
    VALUES (
      NEW.crm_lead_id, NEW.service_journey_id, 'SUPPORT_TICKET_STATUS_CHANGED',
      concat(NEW.ticket_number, ' · ', NEW.status),
      concat('Status changed from ', OLD.status, ' to ', NEW.status),
      auth.uid()
    );
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.sync_support_ticket_status_to_crm() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS support_ticket_status_sync_to_crm ON public.support_tickets;
CREATE TRIGGER support_ticket_status_sync_to_crm
  AFTER UPDATE OF status, priority, assigned_to ON public.support_tickets
  FOR EACH ROW EXECUTE FUNCTION public.sync_support_ticket_status_to_crm();
