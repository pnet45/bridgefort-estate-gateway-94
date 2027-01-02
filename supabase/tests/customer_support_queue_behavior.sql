-- Department-isolated support queue and SLA regression tests.
\set ON_ERROR_STOP on
INSERT INTO public.admin_roles(user_id, role_name)
VALUES ('10000000-0000-0000-0000-000000000008','admin_cs')
ON CONFLICT DO NOTHING;

SET ROLE authenticated;
DO $$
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
  IF NOT EXISTS (SELECT 1 FROM public.support_tickets WHERE id=cs_ticket AND sla_due_at IS NOT NULL) THEN
    RAISE EXCEPTION 'FAIL: SLA deadline was not assigned';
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
END $;
RESET ROLE;
DELETE FROM public.admin_roles WHERE user_id = '10000000-0000-0000-0000-000000000008' AND role_name = 'admin_cs';
