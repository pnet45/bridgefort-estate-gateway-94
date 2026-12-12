# Bridgefort Staff Communications Upgrade — Audit and Delivery Plan

## Scope

Upgrade the Admin Console Email Center and replace the current basic staff group chat with a secure, mobile-first staff communications workspace. This document records the code audit and separates changes that can safely ship as UI fixes from capabilities that require new backend and infrastructure work.

## Email Center audit

### Findings
- The mobile Email Center folder button only opened the drawer; it did not toggle closed.
- The mobile drawer had a separate close icon and a fixed-width panel. Folder and tool navigation could exceed the available portrait viewport.
- The mobile drawer did not repeat the mailbox-access management control available in the desktop sidebar.
- Bulk archive/delete only updated rows in `admin_emails`, excluding contact messages and email logs even though those message types already have move-to-folder handlers.
- The reading pane uses a constrained split layout; full-view mode hid the list but did not explicitly claim the full available width.
- HTML email content is sanitized with DOMPurify. Plain-text email content used small typography.

### Changes in this branch
- The same header control now toggles the mobile folder drawer open and closed; the separate close icon is removed.
- The drawer is a scrollable, bounded-height panel and includes mailbox management controls.
- Bulk archive/delete routes supported selected messages through the existing per-message folder handler, preserving Gmail provider actions and local contact/log folder updates. Provider messages that cannot be managed are skipped with an explanation.
- Full-view reading uses the available width and larger, more readable message typography.
- The profile-picture preview in Admin Console Settings now opens the existing profile page, where the established upload/change workflow lives.

## Staff Chat and Online audit

### Current implementation
- `AdminChat.tsx` is a single shared room backed by `public.admin_chat_messages`.
- The message schema contains sender, plaintext content, a small message-type enum (`text`, `file`, `image`, `system`), one `file_url`, read state and timestamp.
- The UI currently sends and renders text only. It has no conversation list, direct-message model, group membership, typing indicator, reactions, message search, attachment picker, voice/video calling or screen-sharing flow.
- The current row-level policy was migrated to `public.admin_has_permission('admin:view_crm')`. Chat access therefore follows the CRM permission rather than a dedicated staff-communications permission.
- `AdminOnlineUsers.tsx` already maintains staff presence with a heartbeat, realtime updates, available/busy/away status and stale-presence handling. It is a presence roster, not a messaging or meeting system.

### Security and delivery gaps
- Existing chat content is stored as readable plaintext. It is not end-to-end encrypted.
- The existing schema has no conversation membership or recipient model, so it cannot securely enforce one-to-one or private group conversations.
- There is no established private attachment bucket/policy or encrypted attachment metadata contract for this chat.
- There is no WebRTC signaling, meeting-room authorization, TURN service configuration, call lifecycle, device permission handling or screen-share session model.
- Adding camera/microphone/screen-share buttons without signaling, authorization, relay infrastructure and participant controls would create nonfunctional or unsafe controls. These must be delivered as a working calling system, not decorative buttons.

## Recommended Bridgefort communications design

### Messaging
- Dedicated staff-chat access permission and explicit staff eligibility; never infer access from CRM visibility.
- Direct conversations and private group conversations with server-enforced membership.
- Realtime message delivery, typing indicators, presence, unread counts, read receipts, replies/threads, reactions, pinning, search, message editing/deletion policy and notification preferences.
- Image/document/file attachments with allowlisted types, size limits, malware-scanning integration where available, private storage and short-lived authorized downloads.
- Conversation and attachment access tests for staff outside the conversation.

### End-to-end encryption
- Use audited client-side cryptography (Web Crypto or a reviewed protocol library), with a unique conversation key and authenticated per-member key wrapping.
- Keep plaintext message bodies and attachment bytes out of database rows, logs, analytics and server functions.
- Establish device identity/public-key registration, key verification, device revocation, membership-change key rotation and documented recovery behavior.
- Do not call the feature end-to-end encrypted until multi-device, new-member, removed-member, lost-device, key-rotation and ciphertext-only server tests pass. E2EE reduces server-side content recovery; the company must approve the recovery and retention trade-offs.

### Calls and meetings
- WebRTC audio/video calls and screen sharing, with call invitations, accept/decline, mute, camera toggle, device selection, participant list, hang-up and reconnect handling.
- Use an authenticated signaling service and a managed/self-hosted SFU for reliable multi-person meetings; configure TURN credentials for restrictive mobile networks.
- Enforce meeting membership and short-lived session tokens server-side. Request camera, microphone and screen-share permissions only after a user action; handle unsupported browsers and denied permissions clearly.
- Screen sharing is browser/device dependent and must be tested on supported desktop browsers. Mobile browsers may not expose equivalent screen-capture APIs.

## Delivery sequence and release gates

1. **Email usability fixes** — responsive drawer, supported delete/move actions, full-width reading, profile photo entry point. No schema changes.
2. **Chat access and data model** — dedicated permission, conversations, memberships, messages, receipts and RLS. Migration review and isolated tests before production.
3. **Encrypted messaging and files** — key lifecycle, ciphertext-only persistence, encrypted uploads/downloads and security tests.
4. **Realtime collaboration** — typing, presence, reactions, search, notifications and moderation/retention controls.
5. **Audio/video and screen sharing** — signaling, SFU/TURN configuration, call controls, permissions, network recovery and cross-device testing.

## Release safety
- No production database migration or deployment is authorized by this audit.
- Keep the existing chat available until the replacement is tested and a migration/backfill or explicit legacy-history read-only plan is approved.
- Do not expose private chat content to administrators who are not conversation members, even if they have broad CRM permissions.
- Validate mobile portrait, mobile landscape, tablet and desktop, keyboard accessibility, low-bandwidth behavior, RLS isolation and role changes before release.
