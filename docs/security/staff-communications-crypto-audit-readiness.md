# Staff Communications — Independent Cryptographic Audit Readiness

**Status:** Internal preliminary source review only. This is not an independent cryptographic audit, penetration test, certification, or approval to enable the feature.

## Release controls

- Keep `VITE_STAFF_CHAT_ENABLED` unset or `false`.
- Keep `VITE_STAFF_CHAT_CRYPTO_AUDIT_APPROVED` unset or `false`.
- Keep `public.staff_chat_release_control.secure_workspace_verified=false`.
- Do not apply `20261212230000_archive_legacy_admin_chat.sql`.
- Preserve the existing legacy chat until the audit and real-device acceptance tests are signed off.

The database release gate must block conversation data, device registration, recovery backups, key envelopes, messages, attachments, call signalling and the directory for all authenticated roles, including Global Admins, while the verification flag is false.

## Cryptographic construction observed in source

The current browser implementation uses:

- ECDH over NIST P-256 for device-to-device shared secret derivation.
- HKDF-SHA-256 to derive AES-GCM wrapping keys.
- AES-256-GCM for conversation-key envelopes, message text and attachment bytes.
- 32-byte random conversation keys, 12-byte random GCM IVs and 32-byte salts for envelope derivation.
- IndexedDB for local device private keys, trusted-device fingerprints and cached conversation keys.
- A one-time high-entropy recovery code to encrypt an exported PKCS#8 device private key before uploading the encrypted backup.

These are observations about the implementation, not a statement that the complete protocol is secure.

## Preliminary issues requiring specialist review

1. **No forward secrecy / ratchet observed.** Device ECDH keys are long-lived and conversation keys are distributed to devices. The implementation does not show a Double Ratchet or MLS-style epoch/key evolution. The auditor must assess compromise impact, member removal, device revocation, history access and key rotation.
2. **Ciphertext metadata binding — remediation added, independent review pending.** New v2 AES-GCM messages bind ciphertext to conversation ID, message ID, sender, message type and key version. New v2 attachments bind conversation ID, message ID, filename, MIME type and byte size. New v2 key envelopes bind conversation, key version, sender and recipient public-key identities, and recipient device ID. Version prefixes preserve decryption of existing legacy ciphertext without AAD. The auditor must verify the canonical context encoding, downgrade/stripping resistance, metadata immutability assumptions and test vectors; this change is not an audit sign-off.
3. **Recovery metadata binding and key-pair validation — remediation added, independent review pending.** New v2 recovery backups bind ciphertext to account ID, device key ID and public-key coordinates. Restore now exports the recovered private key's public coordinates and rejects a mismatch before persisting the identity. Legacy backups remain readable through their legacy decrypt path but are still checked for public/private key-pair consistency. The auditor must review recovery-code entropy/handling, context binding and migration compatibility.
4. **Trust-state persistence.** Trusted fingerprints are stored in browser IndexedDB. Assess browser-profile loss, device replacement, local storage tampering, XSS, malicious extensions and recovery workflows.
5. **Browser threat model.** Client-side E2EE cannot protect plaintext or keys from malicious same-origin JavaScript, XSS, compromised dependencies, browser extensions or a compromised endpoint. Review CSP, script sources, dependency integrity, logging and error reporting.
6. **Group membership and revocation semantics.** Verify that removing a member or revoking a device always rotates keys for all remaining active devices, prevents future envelope retrieval, and clearly documents that previously decrypted history cannot be clawed back.
7. **Nonce/key lifecycle.** Review random IV generation, collision bounds, key reuse, message volume limits, key version transitions, concurrent rotations and replay handling.
8. **Protocol review and test vectors.** Require documented threat model, independent review of key schedule and envelope format, known-answer tests, tamper tests, fuzzing, cross-browser tests and two-account Android/desktop recovery tests.

## Functional defect found during this internal review

The key-envelope insert path omitted the required `sender_device_id` column, although the database migration makes it NOT NULL and the insert policy validates it against the registered sender public key. This would prevent new conversation key envelopes from being inserted. The follow-up change supplies the active local device row ID and checks that its registered public key matches the local identity before key rotation.

The release gate also initially omitted the `staff_chat_device_backups` table. The follow-up migration applies the same closed-by-default gate and staff permission check to backup reads, inserts and updates, with isolated PostgreSQL tests for ordinary staff and Global Admins.

A production policy inventory also found an older permissive `staff_chat_signals_insert` policy left alongside the stricter replacement. Because PostgreSQL OR-combines permissive policies, the older policy could allow expired call signals. The follow-up migration removes it and requires the `admin:staff_chat` permission for device registration and access; isolated tests assert the stale policy is absent and non-staff cannot register a device after the release flag is opened in the disposable test database.

## Changes prepared for independent review in the professional-upgrade branch

The follow-up implementation branch adds the following defense-in-depth changes while preserving the closed production release gate:

- Versioned AES-GCM AAD for newly encrypted messages, attachments and conversation-key envelopes, with legacy decryption for existing records.
- Recovery-backup AAD binding to account/device/public-key identity and explicit private/public ECDH key-pair verification on restore.
- A full emoji picker, removable reactions, message editing, read-receipt counts, voice-note recording and local previews for image/PDF/audio/video attachments.
- A 20 MB attachment ceiling and allow-listed document/media MIME types.
- Incoming-call signalling remains mounted when the chat dialog is closed.
- TURN credentials are issued only by a server-side Edge Function after authentication and `admin:staff_chat` authorization; temporary credentials are HMAC-derived and expire within a capped one-hour window. No static TURN secret is exposed in frontend build variables.

These are implementation improvements for the auditor to inspect, not a claim that the cryptographic protocol is independently safe. No database release flag or frontend audit-approval flag is changed.

## Required independent audit deliverables

The independent reviewer should be a qualified cryptography/security specialist who did not author this implementation. Obtain a signed report that includes:

- Reviewer identity, qualifications, scope, commit SHA and audit date.
- Threat model and protocol design assessment.
- Key generation, derivation, wrapping, storage, recovery, rotation and revocation review.
- Replay, substitution, downgrade, nonce reuse, key-compromise and malicious-server scenarios.
- Static analysis, manual code review, test evidence and reproducible findings.
- Severity-ranked findings, remediation evidence and explicit residual-risk statement.
- Written approval or rejection for the stated production threat model.

Internal source review and CI passing do not replace this independent sign-off.

## Current implementation changes pending review

The professional-workspace upgrade branch introduces versioned authenticated-encryption contexts for newly created records while retaining legacy decryption compatibility:

- New text ciphertexts use a `v2.` prefix and AES-GCM additional authenticated data (AAD) binds the conversation ID, message ID, sender ID, message type, and key version.
- New attachment ciphertexts use a binary version marker and AAD binds the conversation ID, message ID, original filename, MIME type, file size, and key version.
- New key envelopes use a `v2.` prefix and AAD binds the conversation, key version, recipient device key ID, and both sender and recipient public-key coordinates.
- New recovery backups use a `v2.` prefix and AAD binds the account ID, device key ID, and public-key coordinates. Restore now checks that the recovered private key corresponds to the registered public key before saving it.
- Legacy unprefixed messages, attachments, envelopes, and recovery backups retain their legacy decryption path. The compatibility path is not a security endorsement of legacy ciphertext.
- Message editing and attachment downloads must use the original message key version; key rotation must not cause historical content to be re-encrypted or decrypted with the wrong key.

These changes are engineering improvements, not an audit result. The independent reviewer must specifically inspect version negotiation, canonical AAD construction, key-envelope sender/recipient binding, backup restore and legacy compatibility, key rotation, and downgrade/tampering behavior. Do not mark the audit complete based on this implementation note.
