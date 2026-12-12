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
2. **Ciphertext metadata binding.** AES-GCM encrypt/decrypt calls currently do not supply Additional Authenticated Data (AAD). Review whether ciphertext must be cryptographically bound to conversation ID, message ID, sender, message type, key version and attachment metadata to prevent valid ciphertext replay or context substitution.
3. **Recovery metadata binding and key-pair validation.** The recovery backup encryption currently has no AAD binding the ciphertext to the account/device identifiers. Restore imports the supplied public JWK and decrypted private key but does not prove that they form the same ECDH key pair. Review and fix before production use.
4. **Trust-state persistence.** Trusted fingerprints are stored in browser IndexedDB. Assess browser-profile loss, device replacement, local storage tampering, XSS, malicious extensions and recovery workflows.
5. **Browser threat model.** Client-side E2EE cannot protect plaintext or keys from malicious same-origin JavaScript, XSS, compromised dependencies, browser extensions or a compromised endpoint. Review CSP, script sources, dependency integrity, logging and error reporting.
6. **Group membership and revocation semantics.** Verify that removing a member or revoking a device always rotates keys for all remaining active devices, prevents future envelope retrieval, and clearly documents that previously decrypted history cannot be clawed back.
7. **Nonce/key lifecycle.** Review random IV generation, collision bounds, key reuse, message volume limits, key version transitions, concurrent rotations and replay handling.
8. **Protocol review and test vectors.** Require documented threat model, independent review of key schedule and envelope format, known-answer tests, tamper tests, fuzzing, cross-browser tests and two-account Android/desktop recovery tests.

## Functional defect found during this internal review

The key-envelope insert path omitted the required `sender_device_id` column, although the database migration makes it NOT NULL and the insert policy validates it against the registered sender public key. This would prevent new conversation key envelopes from being inserted. The follow-up change supplies the active local device row ID and checks that its registered public key matches the local identity before key rotation.

The release gate also initially omitted the `staff_chat_device_backups` table. The follow-up migration applies the same closed-by-default gate and staff permission check to backup reads, inserts and updates, with isolated PostgreSQL tests for ordinary staff and Global Admins.

A production policy inventory also found an older permissive `staff_chat_signals_insert` policy left alongside the stricter replacement. Because PostgreSQL OR-combines permissive policies, the older policy could allow expired call signals. The follow-up migration removes it and requires the `admin:staff_chat` permission for device registration and access; isolated tests assert the stale policy is absent and non-staff cannot register a device after the release flag is opened in the disposable test database.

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
