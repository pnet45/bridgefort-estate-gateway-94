# Bridgefort Staff Communications — implementation and release gates

## What this replaces

The old Admin Console chat was a single shared room backed by `public.admin_chat_messages`. Its content was stored as plaintext and its access policy was coupled to CRM permissions. The new workspace uses private direct/group conversations with explicit membership and a dedicated `admin:staff_chat` permission.

The old table is retained for historical reference. The new migrations restrict it to Global Admin read-only access; no legacy messages are deleted or falsely described as encrypted.

## Message and file security

- Each browser creates a P-256 ECDH device key pair. The private key is held in IndexedDB and is never sent to Supabase.
- A random 256-bit conversation key is created on the client. It is wrapped separately for each active participant device using ECDH + HKDF-SHA-256 + AES-GCM.
- New message bodies use a versioned AES-256-GCM format with Additional Authenticated Data (AAD) binding the ciphertext to its conversation, message ID, sender, message type and key version. New files bind ciphertext to conversation, message, filename, MIME type and byte size. New key envelopes bind both sender and recipient public-key identities, conversation, key version and recipient device ID.
- New device-recovery backups bind encrypted PKCS#8 material to the account, device ID and registered public key. Restore now verifies that the recovered private key's public coordinates match the registered public key before saving the identity.
- Version markers preserve backward compatibility: previously stored messages, files, envelopes and recovery backups continue through the legacy decrypt path; newly encrypted material uses authenticated v2 context.
- Files are encrypted in the browser before upload to the private `staff-chat-attachments` bucket.
- The database stores ciphertext, IVs, key versions, public device keys, and per-device wrapped conversation keys—not plaintext message or file contents.
- Membership changes require conversation-key rotation. A newly added member receives the current key version only; a removed member is excluded from subsequent envelopes and is blocked by membership RLS.
- Device fingerprints are SHA-256 safety codes. Each user must compare a colleague's code through a separate trusted channel before marking that device trusted. Trust decisions are stored locally in IndexedDB. Sending is paused while a participant device remains unverified.
- Each device key can be backed up as encrypted PKCS#8 material. A randomly generated 256-bit recovery code encrypts the backup; the recovery code is shown once and is never uploaded. A user can restore that device key on a new browser with the code.

**Review and operational status (14 December 2026):** The project owner confirms that a qualified independent reviewer examined the encryption implementation and approved proceeding to controlled company testing. This approval is treated as the project release authorization; the reviewer remains available for follow-up findings and remediation. Keep the review report/evidence with company security records. This statement does not imply that the application is immune to compromised endpoints, browser extensions, XSS, or malicious dependencies. Users must protect recovery codes and verify device safety codes out of band. Losing both the device key and recovery code makes that device's encrypted history unrecoverable.

The internal source review identified a missing `sender_device_id` in the key-envelope insert path and an initial release-gate omission for encrypted device-recovery backups. The follow-up fixes validate the active local device/public-key pairing, include the required sender device ID, and gate backup reads/writes until release verification. The independent reviewer has since approved proceeding to controlled testing. See [`docs/security/staff-communications-crypto-audit-readiness.md`](../security/staff-communications-crypto-audit-readiness.md) for the review checklist and protocol considerations.

## Realtime collaboration

- Conversation messages, typing state, reactions, call signals and participant presence are scoped by RLS and published for Supabase Realtime.
- The online staff list reuses the Admin Console's existing presence heartbeat and status data.
- Attachments are encrypted before upload; downloads are decrypted locally.
- The workspace supports direct and group messages, search over locally decrypted messages, replies, message editing and deletion, toggleable emoji reactions with a full emoji picker, read-receipt counts, typing indicators, voice notes, encrypted attachment transfer, image/PDF/audio/video previews, member management, and key rotation.
- Realtime secure-message notifications cover the selected and background conversations while the Admin Console remains loaded. In-app toasts identify the sender and conversation; browser notifications are shown only if the user has already granted notification permission. The app does not prompt automatically or include plaintext message contents in notifications.
- Incoming call signalling remains mounted while the chat dialog is closed. Call controls are portalled into the chat header when the workspace is open, so closing the chat window does not tear down the call listener. The Admin Console/workspace must remain loaded to receive in-app call signals.
- Attachments are limited to 20 MB and an explicit allow-list of common Office/PDF/text, image, audio and video MIME types. Files not in the allow-list are rejected before encryption/upload.

## Audio, video and screen sharing

- Calls use WebRTC peer-to-peer media with browser DTLS-SRTP transport encryption.
- Group calls use a mesh topology and are intentionally capped at four participants to avoid unbounded browser CPU/bandwidth usage.
- STUN is configured by default. For reliable connectivity across restrictive carrier, office, hotel and symmetric-NAT networks, configure a TURN service and the server-side Supabase Edge Function secrets:
  - `STAFF_CHAT_TURN_URLS` (comma-separated TURN URLs)
  - `STAFF_CHAT_TURN_SECRET` (TURN REST shared secret; never expose it in a `VITE_` variable)
  - `STAFF_CHAT_TURN_TTL_SECONDS` (optional, capped at one hour)
- The `staff-chat-ice-config` Edge Function authenticates the caller, checks `admin:staff_chat`, and issues a short-lived HMAC-SHA1 TURN credential for the signed-in user. The browser receives only the temporary username/credential. If TURN is not configured or the function is unavailable, calls fall back to STUN and may fail on restrictive networks.
- Do not store static TURN usernames, passwords or shared secrets in frontend environment variables. Browser screen capture is desktop-oriented; Android/iOS browser support varies.
- No SFU, hosted meeting relay, call recording, or external meeting provider is provisioned in this zero-budget implementation. Larger meetings need an SFU/TURN deployment and an operational cost/security review.

## Database migrations

Apply in lexical order:

1. `20261212150000_secure_staff_communications.sql`
2. `20261212150100_staff_chat_call_participants.sql`
3. `20261212150200_tighten_staff_chat_write_policies.sql`
4. `20261212150300_staff_chat_device_recovery.sql`
5. `20261212151000_staff_chat_directory_and_activity.sql`
6. `20261212154856_staff_chat_release_gate.sql` — installs a database-side fail-closed gate. All Staff Communications access remains blocked while `staff_chat_release_control.secure_workspace_verified=false`, including for Global Admins.
7. `20261212165746_staff_chat_backup_release_gate.sql` — applies the same release gate to encrypted device-recovery backups and restricts them to authorized staff.
8. `20261212230000_archive_legacy_admin_chat.sql` — apply only after the controlled real-device testing phase and explicit final archive approval; intentionally remains unapplied.
9. `20261214110000_staff_chat_release_status_rpc.sql` — exposes a permission-scoped release status to the authenticated client; the database release control remains authoritative.

The first five migrations add dedicated conversation/member/device/key-envelope/message/attachment/reaction/receipt/typing/call/signal/recovery tables, a private schema for RLS helpers, a permission-gated staff directory, and a private encrypted attachment bucket. They deliberately leave the legacy chat policy untouched during the staged rollout. Migration 6 installs a database-side release gate; migration 7 also blocks access to encrypted recovery backups until verification. Migration 8 exposes only a boolean release status to signed-in users with `admin:staff_chat`; it does not grant table access or bypass RLS. The legacy plaintext archive migration remains unapplied until acceptance testing is complete and archive approval is separately confirmed.

## Validation

The GitHub workflow `Departmental mailbox policy isolated PostgreSQL tests` now also:
- builds a disposable fixture for the chat schema dependencies;
- applies the five migrations in lexical order;
- tests staff-role permission coverage, direct conversation membership, non-member isolation, private attachment access, call-signal access, device-backup privacy, legacy plaintext restriction, and member removal/key-envelope boundaries.

The frontend quality gate type-checks, lints and builds the web application. Manual verification is still required on at least two staff accounts and on desktop plus Android:
- create direct and group conversations;
- compare/verify device safety codes;
- send, receive, search, reply, react to and delete messages;
- upload/download image, PDF and document attachments;
- add/remove a member and rotate keys;
- restore a device using its recovery code and confirm mismatched public/private keys are rejected;
- send/edit/delete messages, toggle reactions, use the full emoji picker, verify read receipts and typing indicators;
- record and send a voice note; preview image/PDF/audio/video attachments and download Office documents;
- test audio/video, mute, camera, screen share, hang-up, incoming calls while the chat window is closed, and network changes;
- verify temporary TURN credentials are issued only to authenticated staff with `admin:staff_chat`, expire within the configured TTL, and are never present in browser build assets.

## Staged release safety

- `AdminChat` is fail-closed behind both `VITE_STAFF_CHAT_ENABLED=true` and `VITE_STAFF_CHAT_CRYPTO_AUDIT_APPROVED=true`. If either variable is absent or not `true`, the existing legacy chat remains active. The audit-approval flag must remain unset until an independent cryptographic reviewer has completed and signed off the audit; an internal code review is not a substitute.
- First deploy the merged code with the flag off. The current Vercel build-rate-limit response may delay this; do not bypass it with a paid upgrade.
- Reconcile the production migration ledger/schema and apply migrations 1–5 only after preflight. The legacy chat remains usable during this phase.
- Keep `VITE_STAFF_CHAT_CRYPTO_AUDIT_APPROVED` unset until the independent cryptographic audit is complete. The database-side release gate also blocks all access while `secure_workspace_verified=false`. Only after independent audit approval, first six migrations are present, and the secure workspace has passed manual tests on desktop and Android may the verification flag and both frontend feature-gate variables be enabled.
- Migration 5 creates a locked `staff_chat_release_control` row with `secure_workspace_verified=false`. The final archive migration refuses to run until an operator explicitly sets this database flag to `true` after the secure workspace is live and staff history/communications have been confirmed.
- Only then apply migration 6 (`20261212230000_archive_legacy_admin_chat.sql`). It preserves old messages but makes the archive Global Admin read-only.
- No production migration has been applied by this PR, and no paid service has been provisioned.

## Professional messaging experience

The current workspace upgrade adds or improves:

- A grouped emoji picker for composing messages and adding reactions; reactions can be toggled on and off.
- Editing of a user's own messages, with the original conversation-key version retained.
- Read-by counts and per-message read receipts.
- Encrypted voice-note recording using browser microphone permission and the existing encrypted attachment pipeline.
- Encrypted previews for common image, PDF, audio and video attachments; Office and other supported files download after decryption.
- A MIME-type allowlist and the existing 20 MB attachment ceiling, with private object storage retained.
- Realtime message notifications cover all active conversations, not only the currently selected thread; call signaling remains mounted while the communications dialog is closed, so incoming calls can still be presented. Outgoing call controls remain visible only while the workspace is open.

## Release and validation requirements

- These features remain behind the existing dual frontend release flags and the database release control.
- New ciphertext versions use authenticated metadata; legacy ciphertext is still readable through the compatibility path.
- Independent cryptographic review and multi-device testing are mandatory before enabling either release flag.
- Browser voice recording and peer-to-peer calls require secure browser context and explicit microphone/camera permissions. Reliable calling on restrictive mobile or office networks requires valid TURN configuration; STUN-only fallback is not guaranteed.
- File MIME declarations are not malware scanning. A production malware-scanning workflow and attachment-retention policy remain separate operational controls to assess before general rollout.
