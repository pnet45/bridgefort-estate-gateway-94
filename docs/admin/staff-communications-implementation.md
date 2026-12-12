# Bridgefort Staff Communications — implementation and release gates

## What this replaces

The old Admin Console chat was a single shared room backed by `public.admin_chat_messages`. Its content was stored as plaintext and its access policy was coupled to CRM permissions. The new workspace uses private direct/group conversations with explicit membership and a dedicated `admin:staff_chat` permission.

The old table is retained for historical reference. The new migrations restrict it to Global Admin read-only access; no legacy messages are deleted or falsely described as encrypted.

## Message and file security

- Each browser creates a P-256 ECDH device key pair. The private key is held in IndexedDB and is never sent to Supabase.
- A random 256-bit conversation key is created on the client. It is wrapped separately for each active participant device using ECDH + HKDF-SHA-256 + AES-GCM.
- Message bodies are encrypted with AES-256-GCM before insert. Files are encrypted in the browser before upload to the private `staff-chat-attachments` bucket.
- The database stores ciphertext, IVs, key versions, public device keys, and per-device wrapped conversation keys—not plaintext message or file contents.
- Membership changes require conversation-key rotation. A newly added member receives the current key version only; a removed member is excluded from subsequent envelopes and is blocked by membership RLS.
- Device fingerprints are SHA-256 safety codes. Each user must compare a colleague's code through a separate trusted channel before marking that device trusted. Trust decisions are stored locally in IndexedDB. Sending is paused while a participant device remains unverified.
- Each device key can be backed up as encrypted PKCS#8 material. A randomly generated 256-bit recovery code encrypts the backup; the recovery code is shown once and is never uploaded. A user can restore that device key on a new browser with the code.

**Important:** This is an application-level encryption implementation, not a completed independent cryptographic audit. Users must protect their recovery code and verify safety codes out of band. Losing both the device key and recovery code makes that device's encrypted history unrecoverable. Do not market the feature as independently audited or as protection against a compromised endpoint/browser.

The internal source review identified a missing `sender_device_id` in the key-envelope insert path and an initial release-gate omission for encrypted device-recovery backups. The follow-up fixes validate the active local device/public-key pairing, include the required sender device ID, and gate backup reads/writes until release verification. These fixes do not constitute cryptographic approval. See [`docs/security/staff-communications-crypto-audit-readiness.md`](../security/staff-communications-crypto-audit-readiness.md) for the independent auditor's scope and outstanding protocol questions.

## Realtime collaboration

- Conversation messages, typing state, reactions, call signals and participant presence are scoped by RLS and published for Supabase Realtime.
- The online staff list reuses the Admin Console's existing presence heartbeat and status data.
- Attachments are encrypted before upload; downloads are decrypted locally.
- The workspace supports direct and group messages, search over locally decrypted messages, replies, reactions, read receipts, typing indicators, attachment transfer, member management, and key rotation.

## Audio, video and screen sharing

- Calls use WebRTC peer-to-peer media with browser DTLS-SRTP transport encryption.
- Group calls use a mesh topology and are intentionally capped at four participants to avoid unbounded browser CPU/bandwidth usage.
- STUN is configured by default. A TURN relay can be configured with:
  - `VITE_STAFF_CHAT_TURN_URL`
  - `VITE_STAFF_CHAT_TURN_USERNAME`
  - `VITE_STAFF_CHAT_TURN_CREDENTIAL`
- Without TURN, calls may fail on restrictive carrier, office, or hotel networks. Browser screen capture is desktop-oriented; Android/iOS browser support varies.
- No SFU, hosted meeting relay, call recording, or external meeting provider is provisioned in this zero-budget implementation. Larger meetings need an SFU/TURN deployment and an operational cost/security review.

## Database migrations

Apply in lexical order:

1. `20261212150000_secure_staff_communications.sql`
2. `20261212150100_staff_chat_call_participants.sql`
3. `20261212150200_tighten_staff_chat_write_policies.sql`
4. `20261212150300_staff_chat_device_recovery.sql`
5. `20261212151000_staff_chat_directory_and_activity.sql`
6. `20261212154856_staff_chat_release_gate.sql` — installs a database-side fail-closed gate. All Staff Communications access remains blocked while `staff_chat_release_control.secure_workspace_verified=false`, including for Global Admins.
7. `20261212180000_staff_chat_backup_release_gate.sql` — applies the same release gate to encrypted device-recovery backups and restricts them to authorized staff.
8. `20261212230000_archive_legacy_admin_chat.sql` — apply only after independent cryptographic review, real-device verification and explicit release approval.

The first five migrations add dedicated conversation/member/device/key-envelope/message/attachment/reaction/receipt/typing/call/signal/recovery tables, a private schema for RLS helpers, a permission-gated staff directory, and a private encrypted attachment bucket. They deliberately leave the legacy chat policy untouched during the staged rollout. Migration 6 installs a database-side release gate; migration 7 also blocks access to encrypted recovery backups until verification. Migration 8 restricts the old plaintext archive to Global Admin read-only access.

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
- restore a device using its recovery code;
- test audio/video, mute, camera, screen share, hang-up, incoming calls and network changes.

## Staged release safety

- `AdminChat` is fail-closed behind both `VITE_STAFF_CHAT_ENABLED=true` and `VITE_STAFF_CHAT_CRYPTO_AUDIT_APPROVED=true`. If either variable is absent or not `true`, the existing legacy chat remains active. The audit-approval flag must remain unset until an independent cryptographic reviewer has completed and signed off the audit; an internal code review is not a substitute.
- First deploy the merged code with the flag off. The current Vercel build-rate-limit response may delay this; do not bypass it with a paid upgrade.
- Reconcile the production migration ledger/schema and apply migrations 1–5 only after preflight. The legacy chat remains usable during this phase.
- Keep `VITE_STAFF_CHAT_CRYPTO_AUDIT_APPROVED` unset until the independent cryptographic audit is complete. The database-side release gate also blocks all access while `secure_workspace_verified=false`. Only after independent audit approval, first six migrations are present, and the secure workspace has passed manual tests on desktop and Android may the verification flag and both frontend feature-gate variables be enabled.
- Migration 5 creates a locked `staff_chat_release_control` row with `secure_workspace_verified=false`. The final archive migration refuses to run until an operator explicitly sets this database flag to `true` after the secure workspace is live and staff history/communications have been confirmed.
- Only then apply migration 6 (`20261212230000_archive_legacy_admin_chat.sql`). It preserves old messages but makes the archive Global Admin read-only.
- No production migration has been applied by this PR, and no paid service has been provisioned.
