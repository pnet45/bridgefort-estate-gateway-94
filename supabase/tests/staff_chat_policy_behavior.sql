-- Behavioural tests for the Bridgefort Staff Communications migrations.
\set ON_ERROR_STOP on

INSERT INTO public.admin_chat_messages(sender_id, content)
VALUES ('10000000-0000-0000-0000-000000000001', 'legacy plaintext must be restricted');

INSERT INTO public.staff_chat_devices(id, user_id, device_key_id, device_label, public_key_jwk)
VALUES
  ('dddddddd-dddd-dddd-dddd-dddddddddddd','10000000-0000-0000-0000-000000000001','device-user-1','Test device 1','{"kty":"EC","crv":"P-256","x":"x1","y":"y1"}'),
  ('eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee','10000000-0000-0000-0000-000000000002','device-user-2','Test device 2','{"kty":"EC","crv":"P-256","x":"x2","y":"y2"}'),
  ('ffffffff-ffff-ffff-ffff-ffffffffffff','10000000-0000-0000-0000-000000000003','device-user-3','Test device 3','{"kty":"EC","crv":"P-256","x":"x3","y":"y3"}');

-- Verify legacy plaintext table grants before using authenticated test roles.
DO $privilege_check$
BEGIN
  IF has_table_privilege('anon', 'public.admin_chat_messages', 'SELECT')
     OR has_table_privilege('anon', 'public.admin_chat_messages', 'INSERT')
     OR has_table_privilege('authenticated', 'public.admin_chat_messages', 'INSERT')
     OR has_table_privilege('authenticated', 'public.admin_chat_messages', 'UPDATE')
     OR has_table_privilege('authenticated', 'public.admin_chat_messages', 'DELETE') THEN
    RAISE EXCEPTION 'FAIL: legacy plaintext chat retained broad table privileges';
  END IF;
END $privilege_check$;

DO $role_permissions$
DECLARE n integer;
BEGIN
  SELECT count(*) INTO n FROM public.role_permissions
  WHERE role IN ('associate','manager','team_leader')
    AND permission_key='admin:staff_chat' AND is_enabled;
  IF n <> 3 THEN RAISE EXCEPTION 'FAIL: staff chat permission was not granted to all active staff roles'; END IF;
END $role_permissions$;

-- User 1 creates a direct conversation and invites user 2.
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000001', false);

INSERT INTO public.staff_chat_device_backups(
  user_id, device_key_id, public_key_jwk, encrypted_private_key, recovery_iv
) VALUES (
  '10000000-0000-0000-0000-000000000001',
  'device-user-1',
  '{"kty":"EC","crv":"P-256","x":"x1","y":"y1"}',
  'encrypted-pkcs8-backup',
  'MDAwMDAwMDAwMDAw'
);

INSERT INTO public.staff_chat_conversations(id, kind, title, created_by)
VALUES ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'direct', NULL, '10000000-0000-0000-0000-000000000001');

INSERT INTO public.staff_chat_members(conversation_id, user_id, role, added_by)
VALUES
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','10000000-0000-0000-0000-000000000001','owner','10000000-0000-0000-0000-000000000001');

INSERT INTO public.staff_chat_members(conversation_id, user_id, role, added_by)
VALUES
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','10000000-0000-0000-0000-000000000002','member','10000000-0000-0000-0000-000000000001');

DO $$
DECLARE n integer;
BEGIN
  SELECT count(*) INTO n FROM public.staff_chat_directory()
  WHERE role_name IN ('associate','manager','team_leader');
  IF n <> 3 THEN RAISE EXCEPTION 'FAIL: directory omitted associate, manager, or team_leader staff roles'; END IF;

END $$;

-- Authorized members can receive a key envelope; a non-member device cannot.
INSERT INTO public.staff_chat_key_envelopes(
  conversation_id, device_id, sender_device_id, key_version, wrapped_key, iv, salt, sender_public_key_jwk, created_by
) VALUES (
  'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
  'eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee',
  'dddddddd-dddd-dddd-dddd-dddddddddddd',
  1, 'ciphertext-envelope', 'iv', 'salt',
  '{"kty":"EC","crv":"P-256","x":"x1","y":"y1"}',
  '10000000-0000-0000-0000-000000000001'
);


INSERT INTO public.staff_chat_key_envelopes(
  conversation_id, device_id, sender_device_id, key_version, wrapped_key, iv, salt, sender_public_key_jwk, created_by
) VALUES (
  'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
  'dddddddd-dddd-dddd-dddd-dddddddddddd',
  'dddddddd-dddd-dddd-dddd-dddddddddddd',
  1, 'ciphertext-envelope-user-1', 'iv', 'salt',
  '{"kty":"EC","crv":"P-256","x":"x1","y":"y1"}',
  '10000000-0000-0000-0000-000000000001'
);

DO $nonmember_envelope$
BEGIN
  BEGIN
    INSERT INTO public.staff_chat_key_envelopes(
      conversation_id, device_id, sender_device_id, key_version, wrapped_key, iv, salt, sender_public_key_jwk, created_by
    ) VALUES (
      'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
      'ffffffff-ffff-ffff-ffff-ffffffffffff',
      'dddddddd-dddd-dddd-dddd-dddddddddddd',
      1, 'must-not-be-shared', 'iv', 'salt',
      '{"kty":"EC","crv":"P-256","x":"x1","y":"y1"}',
      '10000000-0000-0000-0000-000000000001'
    );
    RAISE EXCEPTION 'FAIL: conversation key envelope was allowed for a non-member device';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;
END $nonmember_envelope$;

INSERT INTO public.staff_chat_messages(id, conversation_id, sender_id, ciphertext, iv, key_version, message_type)
VALUES ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',
  'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
  '10000000-0000-0000-0000-000000000001',
  'Y2lwaGVydGV4dA==', 'MDAwMDAwMDAwMDAw', 1, 'text');

INSERT INTO public.staff_chat_attachments(
  message_id, conversation_id, storage_path, file_name, mime_type, size_bytes, iv
) VALUES (
  'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',
  'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
  'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa/bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb/report.pdf.enc',
  'report.pdf', 'application/pdf', 1024, 'MDAwMDAwMDAwMDAw'
);

INSERT INTO storage.objects(bucket_id, name)
VALUES ('staff-chat-attachments',
  'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa/bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb/report.pdf.enc');

INSERT INTO public.staff_chat_calls(id, conversation_id, initiated_by, call_type, status)
VALUES ('cccccccc-cccc-cccc-cccc-cccccccccccc',
  'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
  '10000000-0000-0000-0000-000000000001', 'audio', 'ringing');

INSERT INTO public.staff_chat_call_participants(call_id, conversation_id, user_id)
VALUES ('cccccccc-cccc-cccc-cccc-cccccccccccc',
  'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
  '10000000-0000-0000-0000-000000000001');

INSERT INTO public.staff_chat_call_signals(
  call_id, conversation_id, sender_id, recipient_id, signal_type, payload
) VALUES (
  'cccccccc-cccc-cccc-cccc-cccccccccccc',
  'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
  '10000000-0000-0000-0000-000000000001',
  '10000000-0000-0000-0000-000000000002',
  'offer', '{"description":{"type":"offer","sdp":"test"}}'
);

DO $$
DECLARE n integer;
BEGIN
  SELECT count(*) INTO n FROM public.staff_chat_key_envelopes
  WHERE conversation_id='aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'
    AND device_id='dddddddd-dddd-dddd-dddd-dddddddddddd';
  IF n <> 1 THEN RAISE EXCEPTION 'FAIL: active device cannot read its own conversation-key envelope'; END IF;
  SELECT count(*) INTO n FROM public.staff_chat_key_envelopes
  WHERE conversation_id='aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'
    AND device_id='eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee';
  IF n <> 0 THEN RAISE EXCEPTION 'FAIL: staff member can read another device key envelope'; END IF;
  SELECT count(*) INTO n FROM public.staff_chat_messages
  WHERE id='bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';
  IF n <> 1 THEN RAISE EXCEPTION 'FAIL: sender cannot read own encrypted message'; END IF;
  SELECT count(*) INTO n FROM storage.objects WHERE bucket_id='staff-chat-attachments';
  IF n <> 1 THEN RAISE EXCEPTION 'FAIL: conversation member cannot read encrypted attachment'; END IF;
  SELECT count(*) INTO n FROM public.staff_chat_call_signals
  WHERE call_id='cccccccc-cccc-cccc-cccc-cccccccccccc';
  IF n <> 1 THEN RAISE EXCEPTION 'FAIL: caller cannot read their own call signal'; END IF;
END $$;

RESET ROLE;
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000002', false);

DO $$
DECLARE n integer;
BEGIN
  SELECT count(*) INTO n FROM public.staff_chat_key_envelopes
  WHERE conversation_id='aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'
    AND device_id='eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee';
  IF n <> 1 THEN RAISE EXCEPTION 'FAIL: invited member cannot read its own key envelope'; END IF;
  SELECT count(*) INTO n FROM public.staff_chat_key_envelopes
  WHERE conversation_id='aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'
    AND device_id='dddddddd-dddd-dddd-dddd-dddddddddddd';
  IF n <> 0 THEN RAISE EXCEPTION 'FAIL: invited member can read another device key envelope'; END IF;
  SELECT count(*) INTO n FROM public.staff_chat_messages
  WHERE id='bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';
  IF n <> 1 THEN RAISE EXCEPTION 'FAIL: invited member cannot read conversation messages'; END IF;
  SELECT count(*) INTO n FROM storage.objects WHERE bucket_id='staff-chat-attachments';
  IF n <> 1 THEN RAISE EXCEPTION 'FAIL: invited member cannot download encrypted attachments'; END IF;
  SELECT count(*) INTO n FROM public.staff_chat_call_signals
  WHERE call_id='cccccccc-cccc-cccc-cccc-cccccccccccc';
  IF n <> 1 THEN RAISE EXCEPTION 'FAIL: call recipient cannot receive their signal'; END IF;
  SELECT count(*) INTO n FROM public.staff_chat_device_backups;
  IF n <> 0 THEN RAISE EXCEPTION 'FAIL: another staff member can read a private device recovery backup'; END IF;
  SELECT count(*) INTO n FROM public.admin_chat_messages;
  IF n <> 0 THEN RAISE EXCEPTION 'FAIL: ordinary staff can still read legacy plaintext chat'; END IF;
END $$;

RESET ROLE;
UPDATE public.admin_roles SET role_name='revoked_staff'
WHERE user_id='10000000-0000-0000-0000-000000000002';

SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000002', false);
DO $permission_revocation$
DECLARE n integer;
BEGIN
  SELECT count(*) INTO n FROM public.staff_chat_messages
  WHERE id='bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';
  IF n <> 0 THEN RAISE EXCEPTION 'FAIL: staff-chat permission revocation did not block existing conversation access'; END IF;
END $permission_revocation$;

RESET ROLE;
UPDATE public.admin_roles SET role_name='admin_acct'
WHERE user_id='10000000-0000-0000-0000-000000000002';

SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000003', false);

DO $$
DECLARE n integer;
BEGIN
  SELECT count(*) INTO n FROM public.staff_chat_messages
  WHERE id='bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';
  IF n <> 0 THEN RAISE EXCEPTION 'FAIL: non-member can read private conversation messages'; END IF;
  SELECT count(*) INTO n FROM storage.objects WHERE bucket_id='staff-chat-attachments';
  IF n <> 0 THEN RAISE EXCEPTION 'FAIL: non-member can read private conversation attachments'; END IF;
  SELECT count(*) INTO n FROM public.staff_chat_call_signals
  WHERE call_id='cccccccc-cccc-cccc-cccc-cccccccccccc';
  IF n <> 0 THEN RAISE EXCEPTION 'FAIL: non-member can read call signaling'; END IF;
END $$;

RESET ROLE;
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000005', false);

DO $$
DECLARE n integer;
BEGIN
  SELECT count(*) INTO n FROM public.admin_chat_messages;
  IF n <> 1 THEN RAISE EXCEPTION 'FAIL: Global Admin cannot read retained legacy chat history'; END IF;
  BEGIN
    INSERT INTO public.admin_chat_messages(sender_id, content)
    VALUES ('10000000-0000-0000-0000-000000000005', 'should be read-only');
    RAISE EXCEPTION 'FAIL: Global Admin can write to legacy plaintext chat';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;
END $$;

RESET ROLE;
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000001', false);

UPDATE public.staff_chat_members
SET removed_at = now()
WHERE conversation_id='aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'
  AND user_id='10000000-0000-0000-0000-000000000002';

DO $historical_device$
DECLARE n integer;
BEGIN
  SELECT count(*) INTO n FROM public.staff_chat_members
  WHERE conversation_id='aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'
    AND user_id='10000000-0000-0000-0000-000000000002' AND removed_at IS NOT NULL;
  IF n <> 1 THEN RAISE EXCEPTION 'FAIL: conversation owner cannot remove a participant'; END IF;
  SELECT count(*) INTO n FROM public.staff_chat_devices
  WHERE id='eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee';
  IF n <> 1 THEN RAISE EXCEPTION 'FAIL: active members cannot verify a former participant device used by historical key envelopes'; END IF;
END $historical_device$;

RESET ROLE;
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000002', false);

DO $$
DECLARE n integer;
BEGIN
  SELECT count(*) INTO n FROM public.staff_chat_messages
  WHERE id='bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';
  IF n <> 0 THEN RAISE EXCEPTION 'FAIL: removed member can still read private messages'; END IF;
  SELECT count(*) INTO n FROM public.staff_chat_key_envelopes
  WHERE conversation_id='aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
  IF n <> 0 THEN RAISE EXCEPTION 'FAIL: removed member can still read conversation key envelopes'; END IF;
  SELECT count(*) INTO n FROM storage.objects WHERE bucket_id='staff-chat-attachments';
  IF n <> 0 THEN RAISE EXCEPTION 'FAIL: removed member can still access private attachments'; END IF;
  BEGIN
    INSERT INTO public.staff_chat_messages(conversation_id, sender_id, ciphertext, iv, key_version)
    VALUES ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
      '10000000-0000-0000-0000-000000000002', 'no', 'iv', 1);
    RAISE EXCEPTION 'FAIL: removed member can still send messages';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;
  BEGIN
    INSERT INTO public.staff_chat_key_envelopes(
      conversation_id, device_id, sender_device_id, key_version, wrapped_key, iv, salt, sender_public_key_jwk, created_by
    ) VALUES (
      'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
      'eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee',
      'eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee',
      2, 'must-not-be-rotated-to-removed-device', 'iv', 'salt',
      '{"kty":"EC","crv":"P-256","x":"x2","y":"y2"}',
      '10000000-0000-0000-0000-000000000002'
    );
    RAISE EXCEPTION 'FAIL: removed member can still receive a new conversation key';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;
END $$;

RESET ROLE;
