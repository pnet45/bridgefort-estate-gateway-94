\set ON_ERROR_STOP on
SET ROLE authenticated;
DO $$
DECLARE
  requester uuid := '10000000-0000-0000-0000-000000000001';
  it_admin uuid := '10000000-0000-0000-0000-000000000004';
  global_admin uuid := '10000000-0000-0000-0000-000000000005';
  generic_admin uuid := '10000000-0000-0000-0000-000000000006';
  director uuid := '10000000-0000-0000-0000-000000000007';
  own_conversation uuid;
  other_conversation uuid;
  n integer;
BEGIN
  PERFORM set_config('request.jwt.claim.sub', it_admin::text, false);
  IF NOT public.is_live_chat_support_agent(it_admin) THEN RAISE EXCEPTION 'FAIL: admin_it must access live support'; END IF;
  PERFORM set_config('request.jwt.claim.sub', global_admin::text, false);
  IF NOT public.is_live_chat_support_agent(global_admin) THEN RAISE EXCEPTION 'FAIL: Global Admin must access live support'; END IF;
  PERFORM set_config('request.jwt.claim.sub', generic_admin::text, false);
  IF public.is_live_chat_support_agent(generic_admin) THEN RAISE EXCEPTION 'FAIL: generic admin must not access live support'; END IF;
  PERFORM set_config('request.jwt.claim.sub', director::text, false);
  IF public.is_live_chat_support_agent(director) THEN RAISE EXCEPTION 'FAIL: non-IT director must not access live support'; END IF;

  PERFORM set_config('request.jwt.claim.sub', requester::text, false);
  INSERT INTO public.support_live_conversations(requester_id, subject)
  VALUES (requester, 'Cannot open the CRM workspace') RETURNING id INTO own_conversation;
  INSERT INTO public.support_live_messages(conversation_id, sender_id, body)
  VALUES (own_conversation, requester, 'The CRM menu does not open on my phone.');

  PERFORM set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000002', false);
  INSERT INTO public.support_live_conversations(requester_id, subject)
  VALUES ('10000000-0000-0000-0000-000000000002', 'Separate private request') RETURNING id INTO other_conversation;

  PERFORM set_config('request.jwt.claim.sub', requester::text, false);
  SELECT count(*) INTO n FROM public.support_live_conversations WHERE id = own_conversation;
  IF n <> 1 THEN RAISE EXCEPTION 'FAIL: requester must see own conversation'; END IF;
  SELECT count(*) INTO n FROM public.support_live_conversations WHERE id = other_conversation;
  IF n <> 0 THEN RAISE EXCEPTION 'FAIL: requester must not see another account conversation'; END IF;

  PERFORM set_config('request.jwt.claim.sub', generic_admin::text, false);
  SELECT count(*) INTO n FROM public.support_live_conversations;
  IF n <> 0 THEN RAISE EXCEPTION 'FAIL: generic administrator accessed live chat queue'; END IF;
  BEGIN
    INSERT INTO public.support_live_messages(conversation_id, sender_id, body)
    VALUES (own_conversation, generic_admin, 'Unauthorised administrator message');
    RAISE EXCEPTION 'FAIL: generic administrator sent a live chat message';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  PERFORM set_config('request.jwt.claim.sub', it_admin::text, false);
  SELECT count(*) INTO n FROM public.support_live_conversations WHERE id IN (own_conversation, other_conversation);
  IF n <> 2 THEN RAISE EXCEPTION 'FAIL: IT Support must see incoming conversations'; END IF;
  INSERT INTO public.support_live_messages(conversation_id, sender_id, body)
  VALUES (own_conversation, it_admin, 'IT Support is reviewing your request.');
  PERFORM set_config('request.jwt.claim.sub', requester::text, false);
  SELECT count(*) INTO n FROM public.support_live_messages WHERE conversation_id = own_conversation;
  IF n <> 2 THEN RAISE EXCEPTION 'FAIL: requester must see IT Support response'; END IF;

  PERFORM set_config('request.jwt.claim.sub', global_admin::text, false);
  SELECT count(*) INTO n FROM public.support_live_conversations WHERE id IN (own_conversation, other_conversation);
  IF n <> 2 THEN RAISE EXCEPTION 'FAIL: Global Admin must see the live support queue'; END IF;

  RAISE NOTICE 'PASS: private requester access, IT-only queue, Global Admin access, and generic-admin/director denial';
END $$;
RESET ROLE;
