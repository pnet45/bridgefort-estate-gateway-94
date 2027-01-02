-- Department-isolated support queue and SLA regression tests.
\set ON_ERROR_STOP on
BEGIN;
INSERT INTO public.admin_roles(user_id, role_name)
VALUES ('10000000-0000-0000-0000-000000000008','admin_cs')
ON CONFLICT DO NOTHING;

SET ROLE authenticated;
DO $support_test$
DECLARE
  requester uuid := '10000000-0000-0000-0000-000000000001';
  other_user uuid := '10000000-0000-0000-0000-000000000010';
  it_admin uuid := '10000000-0000-0000-0000-000000000004';
  cs_admin uuid := '10000000-0000-0000-0000-000000000008';
  cs_ticket uuid;
  it_ticket uuid;
  n integer;
  dept text;
  ref text;
BEGIN
  PERFORM set_config('request.jwt.claim.sub', requester::text, false);
  INSERT INTO public.support_tickets(requester_id,subject,category,description,priority)
  VALUES (requester,'Property allocation enquiry','inquiry','Please clarify my property allocation status.','high')
  RETURNING id,department,ticket_number INTO cs_ticket,dept,ref;
  IF dept <> 'customer_service' OR ref NOT LIKE 'BF-CS-%' THEN
    RAISE EXCEPTION 'FAIL: customer enquiry was not routed to Customer Service with BF-CS reference';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.support_tickets WHERE id=cs_ticket AND sla_due_at IS NOT NULL AND priority='normal') THEN
    RAISE EXCEPTION 'FAIL: requester priority was not safely normalised or SLA deadline was not assigned';
  END IF;
  IF NOT EXISTS (
    SELECT 1
    FROM public.support_tickets t
    JOIN public.service_journeys j ON j.id = t.service_journey_id
    WHERE t.id = cs_ticket
      AND t.crm_lead_id = '40000000-0000-0000-0000-000000000001'
      AND j.lead_id = t.crm_lead_id
      AND j.service_type = 'GENERAL_ENQUIRY'
      AND j.source_record_type = 'support_ticket'
      AND j.source_record_id = t.id
  ) THEN
    RAISE EXCEPTION 'FAIL: support ticket was not linked to its existing CRM lead and service journey';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.crm_activities
    WHERE journey_id = (SELECT service_journey_id FROM public.support_tickets WHERE id = cs_ticket)
      AND activity_type = 'SUPPORT_TICKET_CREATED'
  ) THEN
    RAISE EXCEPTION 'FAIL: CRM activity timeline was not updated for the support ticket';
  END IF;
  PERFORM set_config('request.jwt.claim.sub', cs_admin::text, false);
  UPDATE public.support_tickets SET status='in_progress', assigned_to=cs_admin WHERE id=cs_ticket;
  IF NOT EXISTS (
    SELECT 1 FROM public.service_journeys j
    JOIN public.support_tickets t ON t.service_journey_id = j.id
    WHERE t.id=cs_ticket AND j.status='IN_PROGRESS' AND j.assigned_to=cs_admin
  ) THEN
    RAISE EXCEPTION 'FAIL: support status or assignment was not synchronized to the CRM journey';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.crm_activities
    WHERE journey_id = (SELECT service_journey_id FROM public.support_tickets WHERE id = cs_ticket)
      AND activity_type = 'SUPPORT_TICKET_STATUS_CHANGED'
  ) THEN
    RAISE EXCEPTION 'FAIL: support status change was not added to the CRM timeline';
  END IF;

  PERFORM set_config('request.jwt.claim.sub', other_user::text, false);
  INSERT INTO public.support_tickets(requester_id,subject,category,description,priority)
  VALUES (other_user,'Cannot sign in','help','The portal login returns an error on my phone.','urgent')
  RETURNING id,department,ticket_number INTO it_ticket,dept,ref;
  IF dept <> 'it' OR ref NOT LIKE 'BF-IT-%' THEN
    RAISE EXCEPTION 'FAIL: technical help was not routed to IT with BF-IT reference';
  END IF;

  PERFORM set_config('request.jwt.claim.sub', cs_admin::text, false);
  SELECT count(*) INTO n FROM public.support_tickets WHERE id=cs_ticket;
  IF n <> 1 THEN RAISE EXCEPTION 'FAIL: admin_cs cannot see Customer Service tickets'; END IF;
  SELECT count(*) INTO n FROM public.support_tickets WHERE id=it_ticket;
  IF n <> 0 THEN RAISE EXCEPTION 'FAIL: admin_cs can see IT tickets'; END IF;
  INSERT INTO public.support_ticket_messages(ticket_id,author_id,body,is_internal)
  VALUES (cs_ticket,cs_admin,'Internal Customer Service triage note.',true);
  INSERT INTO public.support_ticket_messages(ticket_id,author_id,body,is_internal)
  VALUES (cs_ticket,cs_admin,'We are reviewing your enquiry.',false);
  IF NOT EXISTS (SELECT 1 FROM public.support_tickets WHERE id=cs_ticket AND first_response_at IS NOT NULL) THEN
    RAISE EXCEPTION 'FAIL: first public response timestamp was not recorded';
  END IF;
  SELECT count(*) INTO n FROM public.support_ticket_messages WHERE ticket_id=cs_ticket AND is_internal;
  IF n <> 1 THEN RAISE EXCEPTION 'FAIL: Customer Service cannot create/read internal notes'; END IF;

  PERFORM set_config('request.jwt.claim.sub', it_admin::text, false);
  SELECT count(*) INTO n FROM public.support_tickets WHERE id=it_ticket;
  IF n <> 1 THEN RAISE EXCEPTION 'FAIL: admin_it cannot see IT tickets'; END IF;
  SELECT count(*) INTO n FROM public.support_tickets WHERE id=cs_ticket;
  IF n <> 0 THEN RAISE EXCEPTION 'FAIL: admin_it can see Customer Service tickets'; END IF;

  PERFORM set_config('request.jwt.claim.sub', requester::text, false);
  SELECT count(*) INTO n FROM public.support_ticket_messages WHERE ticket_id=cs_ticket AND is_internal;
  IF n <> 0 THEN RAISE EXCEPTION 'FAIL: requester can read internal Customer Service notes'; END IF;
  RAISE NOTICE 'PASS: department routing, ticket prefixes, SLA deadline, department isolation and private internal notes';
END $support_test$;
RESET ROLE;
ROLLBACK;
