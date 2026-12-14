/**
 * Client-side cryptography for Bridgefort staff communications.
 *
 * Message bodies and attachment bytes are encrypted in the browser before they
 * are sent to Supabase. Device private keys and cached conversation keys are
 * persisted only in IndexedDB; no private key is uploaded.
 */
export interface StaffChatDeviceIdentity {
  userId: string;
  deviceKeyId: string;
  deviceLabel: string;
  publicKeyJwk: JsonWebKey;
  privateKey: CryptoKey;
  recoveryBackup?: { encryptedPrivateKey: string; recoveryIv: string };
  recoveryCodeOnce?: string;
}

export interface StaffChatKeyEnvelope {
  wrapped_key: string;
  iv: string;
  salt: string;
  sender_public_key_jwk: JsonWebKey;
}

const DB_NAME = 'bridgefort-staff-chat-keys-v1';
const DB_VERSION = 2;
const DEVICE_STORE = 'devices';
const CONVERSATION_KEY_STORE = 'conversationKeys';
const TRUSTED_DEVICE_STORE = 'trustedDevices';

function openKeyDatabase(): Promise<IDBDatabase> {
  if (typeof indexedDB === 'undefined') {
    return Promise.reject(new Error('Secure local key storage is unavailable in this browser.'));
  }
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(DEVICE_STORE)) db.createObjectStore(DEVICE_STORE);
      if (!db.objectStoreNames.contains(CONVERSATION_KEY_STORE)) db.createObjectStore(CONVERSATION_KEY_STORE);
      if (!db.objectStoreNames.contains(TRUSTED_DEVICE_STORE)) db.createObjectStore(TRUSTED_DEVICE_STORE);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('Could not open secure key storage.'));
  });
}

async function readStore<T>(storeName: string, key: IDBValidKey): Promise<T | undefined> {
  const db = await openKeyDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    const request = tx.objectStore(storeName).get(key);
    request.onsuccess = () => resolve(request.result as T | undefined);
    request.onerror = () => reject(request.error || new Error('Could not read local key storage.'));
    tx.oncomplete = () => db.close();
    tx.onerror = () => { db.close(); reject(tx.error); };
  });
}

async function writeStore(storeName: string, key: IDBValidKey, value: unknown): Promise<void> {
  const db = await openKeyDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    tx.objectStore(storeName).put(value, key);
    tx.oncomplete = () => { db.close(); resolve(); };
    tx.onerror = () => { db.close(); reject(tx.error || new Error('Could not save local key storage.')); };
    tx.onabort = () => { db.close(); reject(tx.error || new Error('Local key storage was interrupted.')); };
  });
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}

function base64ToBytes(value: string): Uint8Array<ArrayBuffer> {
  const binary = atob(value);
  const bytes = new Uint8Array(new ArrayBuffer(binary.length));
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function randomBytes(length: number): Uint8Array {
  return crypto.getRandomValues(new Uint8Array(length));
}

function canonicalPublicKey(publicKeyJwk: JsonWebKey): string {
  return [publicKeyJwk.kty || '', publicKeyJwk.crv || '', publicKeyJwk.x || '', publicKeyJwk.y || ''].join('.');
}

function aadBytes(context: string): ArrayBuffer {
  return toArrayBuffer(new TextEncoder().encode(context));
}

export async function getOrCreateStaffChatDevice(userId: string): Promise<StaffChatDeviceIdentity> {
  const existing = await readStore<StaffChatDeviceIdentity>(DEVICE_STORE, userId);
  if (existing?.privateKey && existing.publicKeyJwk && existing.deviceKeyId) {
    return existing;
  }

  const pair = await crypto.subtle.generateKey(
    { name: 'ECDH', namedCurve: 'P-256' },
    true,
    ['deriveBits']
  ) as CryptoKeyPair;
  const publicKeyJwk = await crypto.subtle.exportKey('jwk', pair.publicKey);
  const deviceKeyId = crypto.randomUUID();
  const privateKeyBytes = await crypto.subtle.exportKey('pkcs8', pair.privateKey);
  const recoveryBytes = randomBytes(32);
  const recoveryIv = randomBytes(12);
  const recoveryKey = await crypto.subtle.importKey('raw', toArrayBuffer(recoveryBytes), { name: 'AES-GCM' }, false, ['encrypt']);
  const recoveryContext = JSON.stringify(['bridgefort-staff-chat-recovery', 'v2', userId, deviceKeyId, canonicalPublicKey(publicKeyJwk)]);
  const encryptedPrivateKey = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: toArrayBuffer(recoveryIv), additionalData: aadBytes(recoveryContext) },
    recoveryKey,
    privateKeyBytes
  );
  const privateKey = await crypto.subtle.importKey(
    'pkcs8', privateKeyBytes, { name: 'ECDH', namedCurve: 'P-256' }, false, ['deriveBits']
  );
  const identity: StaffChatDeviceIdentity = {
    userId,
    deviceKeyId,
    deviceLabel: typeof navigator !== 'undefined' ? navigator.userAgent.slice(0, 90) : 'This device',
    publicKeyJwk,
    privateKey,
    recoveryBackup: {
      encryptedPrivateKey: `v2.${bytesToBase64(new Uint8Array(encryptedPrivateKey))}`,
      recoveryIv: bytesToBase64(recoveryIv),
    },
  };
  await writeStore(DEVICE_STORE, userId, identity);
  return { ...identity, recoveryCodeOnce: bytesToBase64(recoveryBytes) };
}

async function deriveEnvelopeKey(
  privateKey: CryptoKey,
  remotePublicJwk: JsonWebKey,
  salt: Uint8Array,
  context: string
): Promise<CryptoKey> {
  const remotePublicKey = await crypto.subtle.importKey(
    'jwk',
    remotePublicJwk,
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    []
  );
  const sharedBits = await crypto.subtle.deriveBits(
    { name: 'ECDH', public: remotePublicKey },
    privateKey,
    256
  );
  const hkdfKey = await crypto.subtle.importKey('raw', sharedBits, 'HKDF', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt: toArrayBuffer(salt),
      info: toArrayBuffer(new TextEncoder().encode(context)),
    },
    hkdfKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

export async function wrapStaffChatConversationKey(
  rawConversationKey: Uint8Array,
  sender: StaffChatDeviceIdentity,
  recipientPublicKey: JsonWebKey,
  conversationId: string,
  keyVersion: number,
  recipientDeviceId: string
): Promise<StaffChatKeyEnvelope> {
  const salt = randomBytes(32);
  const iv = randomBytes(12);
  const context = JSON.stringify(['bridgefort-staff-chat', 'v1', conversationId, keyVersion, recipientDeviceId]);
  const wrappingKey = await deriveEnvelopeKey(sender.privateKey, recipientPublicKey, salt, context);
  const envelopeContext = JSON.stringify(['bridgefort-staff-chat-envelope', 'v2', conversationId, keyVersion, recipientDeviceId, canonicalPublicKey(sender.publicKeyJwk), canonicalPublicKey(recipientPublicKey)]);
  const wrapped = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: toArrayBuffer(iv), additionalData: aadBytes(envelopeContext) },
    wrappingKey,
    toArrayBuffer(rawConversationKey)
  );
  return {
    wrapped_key: `v2.${bytesToBase64(new Uint8Array(wrapped))}`,
    iv: bytesToBase64(iv),
    salt: bytesToBase64(salt),
    sender_public_key_jwk: sender.publicKeyJwk,
  };
}

export async function unwrapStaffChatConversationKey(
  envelope: StaffChatKeyEnvelope,
  recipient: StaffChatDeviceIdentity,
  conversationId: string,
  keyVersion: number
): Promise<CryptoKey> {
  const wrappedV2 = envelope.wrapped_key.startsWith('v2.');
  // v1 envelopes were derived using the original delimiter-separated HKDF info.
  // Preserve that exact byte sequence for existing records; new v2 envelopes use canonical JSON.
  const context = wrappedV2
    ? JSON.stringify(['bridgefort-staff-chat', 'v1', conversationId, keyVersion, recipient.deviceKeyId])
    : `bridgefort-staff-chat|v1|${conversationId}|${keyVersion}|${recipient.deviceKeyId}`;
  const wrappingKey = await deriveEnvelopeKey(
    recipient.privateKey,
    envelope.sender_public_key_jwk,
    base64ToBytes(envelope.salt),
    context
  );
  const envelopeContext = JSON.stringify(['bridgefort-staff-chat-envelope', 'v2', conversationId, keyVersion, recipient.deviceKeyId, canonicalPublicKey(envelope.sender_public_key_jwk), canonicalPublicKey(recipient.publicKeyJwk)]);
  const raw = await crypto.subtle.decrypt(
    wrappedV2
      ? { name: 'AES-GCM', iv: base64ToBytes(envelope.iv), additionalData: aadBytes(envelopeContext) }
      : { name: 'AES-GCM', iv: base64ToBytes(envelope.iv) },
    wrappingKey,
    base64ToBytes(wrappedV2 ? envelope.wrapped_key.slice(3) : envelope.wrapped_key)
  );
  return crypto.subtle.importKey('raw', raw, { name: 'AES-GCM' }, true, ['encrypt', 'decrypt']);
}

export async function cacheStaffChatConversationKey(
  conversationId: string,
  keyVersion: number,
  key: CryptoKey
): Promise<void> {
  await writeStore(CONVERSATION_KEY_STORE, `${conversationId}:${keyVersion}`, key);
}

export async function getCachedStaffChatConversationKey(
  conversationId: string,
  keyVersion: number
): Promise<CryptoKey | undefined> {
  return readStore<CryptoKey>(CONVERSATION_KEY_STORE, `${conversationId}:${keyVersion}`);
}

export async function createStaffChatConversationKey(): Promise<{ raw: Uint8Array; key: CryptoKey }> {
  const raw = randomBytes(32);
  const key = await crypto.subtle.importKey('raw', toArrayBuffer(raw), { name: 'AES-GCM' }, true, ['encrypt', 'decrypt']);
  return { raw, key };
}

export async function encryptStaffChatText(
  key: CryptoKey,
  plaintext: string,
  aadContext?: string
): Promise<{ ciphertext: string; iv: string }> {
  const iv = randomBytes(12);
  const encrypted = await crypto.subtle.encrypt(
    aadContext
      ? { name: 'AES-GCM', iv: toArrayBuffer(iv), additionalData: aadBytes(aadContext) }
      : { name: 'AES-GCM', iv: toArrayBuffer(iv) },
    key,
    toArrayBuffer(new TextEncoder().encode(plaintext))
  );
  const encoded = bytesToBase64(new Uint8Array(encrypted));
  return { ciphertext: aadContext ? `v2.${encoded}` : encoded, iv: bytesToBase64(iv) };
}

export async function decryptStaffChatText(
  key: CryptoKey,
  ciphertext: string,
  iv: string,
  aadContext?: string
): Promise<string> {
  const version2 = ciphertext.startsWith('v2.');
  if (version2 && !aadContext) throw new Error('Authenticated message context is required to decrypt this message.');
  const decrypted = await crypto.subtle.decrypt(
    version2
      ? { name: 'AES-GCM', iv: base64ToBytes(iv), additionalData: aadBytes(aadContext!) }
      : { name: 'AES-GCM', iv: base64ToBytes(iv) },
    key,
    base64ToBytes(version2 ? ciphertext.slice(3) : ciphertext)
  );
  return new TextDecoder().decode(decrypted);
}

const STAFF_CHAT_FILE_V2_MAGIC = new Uint8Array([0x42, 0x46, 0x53, 0x43, 0x32]);

export async function encryptStaffChatFile(
  key: CryptoKey,
  file: File,
  aadContext?: string
): Promise<{ encryptedBlob: Blob; iv: string }> {
  const iv = randomBytes(12);
  const encrypted = await crypto.subtle.encrypt(
    aadContext
      ? { name: 'AES-GCM', iv: toArrayBuffer(iv), additionalData: aadBytes(aadContext) }
      : { name: 'AES-GCM', iv: toArrayBuffer(iv) },
    key,
    await file.arrayBuffer()
  );
  const parts = aadContext ? [STAFF_CHAT_FILE_V2_MAGIC, encrypted] : [encrypted];
  return { encryptedBlob: new Blob(parts, { type: 'application/octet-stream' }), iv: bytesToBase64(iv) };
}

export async function decryptStaffChatFile(
  key: CryptoKey,
  encryptedBlob: Blob,
  iv: string,
  mimeType: string,
  aadContext?: string
): Promise<Blob> {
  const bytes = new Uint8Array(await encryptedBlob.arrayBuffer());
  const version2 = STAFF_CHAT_FILE_V2_MAGIC.every((byte, index) => bytes[index] === byte);
  if (version2 && !aadContext) throw new Error('Authenticated attachment context is required to decrypt this file.');
  const payload = version2 ? bytes.slice(STAFF_CHAT_FILE_V2_MAGIC.length) : bytes;
  const decrypted = await crypto.subtle.decrypt(
    version2
      ? { name: 'AES-GCM', iv: base64ToBytes(iv), additionalData: aadBytes(aadContext!) }
      : { name: 'AES-GCM', iv: base64ToBytes(iv) },
    key,
    payload
  );
  return new Blob([decrypted], { type: mimeType || 'application/octet-stream' });
}

export async function getStaffChatDeviceFingerprint(publicKeyJwk: JsonWebKey): Promise<string> {
  const canonical = [publicKeyJwk.kty || '', publicKeyJwk.crv || '', publicKeyJwk.x || '', publicKeyJwk.y || ''].join('.');
  const digest = await crypto.subtle.digest('SHA-256', toArrayBuffer(new TextEncoder().encode(canonical)));
  const hex = Array.from(new Uint8Array(digest)).map(byte => byte.toString(16).padStart(2, '0')).join('').toUpperCase();
  return hex.match(/.{1,4}/g)?.join(' ') || hex;
}

export async function trustStaffChatDevice(
  userId: string,
  deviceKeyId: string,
  fingerprint: string
): Promise<void> {
  await writeStore(TRUSTED_DEVICE_STORE, `${userId}:${deviceKeyId}`, {
    userId,
    deviceKeyId,
    fingerprint,
    verifiedAt: new Date().toISOString(),
  });
}

export async function isStaffChatDeviceTrusted(
  userId: string,
  deviceKeyId: string,
  fingerprint: string
): Promise<boolean> {
  const trusted = await readStore<{ fingerprint: string }>(TRUSTED_DEVICE_STORE, `${userId}:${deviceKeyId}`);
  return trusted?.fingerprint === fingerprint;
}

export async function getStoredStaffChatDevice(userId: string): Promise<StaffChatDeviceIdentity | undefined> {
  return readStore<StaffChatDeviceIdentity>(DEVICE_STORE, userId);
}

export async function importVerifiedStaffChatPrivateKey(
  publicKeyJwk: JsonWebKey,
  privateKeyBytes: ArrayBuffer
): Promise<CryptoKey> {
  const extractablePrivateKey = await crypto.subtle.importKey(
    'pkcs8',
    privateKeyBytes,
    { name: 'ECDH', namedCurve: 'P-256' },
    true,
    ['deriveBits']
  );
  const privateJwk = await crypto.subtle.exportKey('jwk', extractablePrivateKey);
  if (
    privateJwk.kty !== publicKeyJwk.kty ||
    privateJwk.crv !== publicKeyJwk.crv ||
    privateJwk.x !== publicKeyJwk.x ||
    privateJwk.y !== publicKeyJwk.y
  ) {
    throw new Error('The restored private key does not match the registered public key. Recovery was stopped.');
  }
  return crypto.subtle.importKey(
    'pkcs8',
    privateKeyBytes,
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    ['deriveBits']
  );
}

export async function restoreStaffChatDeviceIdentity(
  userId: string,
  deviceKeyId: string,
  publicKeyJwk: JsonWebKey,
  encryptedPrivateKey: string,
  recoveryIv: string,
  recoveryCode: string,
  deviceLabel = 'Restored staff device'
): Promise<StaffChatDeviceIdentity> {
  const recoveryKey = await crypto.subtle.importKey(
    'raw',
    base64ToBytes(recoveryCode.trim()),
    { name: 'AES-GCM' },
    false,
    ['decrypt']
  );
  const recoveryV2 = encryptedPrivateKey.startsWith('v2.');
  const recoveryContext = JSON.stringify(['bridgefort-staff-chat-recovery', 'v2', userId, deviceKeyId, canonicalPublicKey(publicKeyJwk)]);
  const privateKeyBytes = await crypto.subtle.decrypt(
    recoveryV2
      ? { name: 'AES-GCM', iv: base64ToBytes(recoveryIv), additionalData: aadBytes(recoveryContext) }
      : { name: 'AES-GCM', iv: base64ToBytes(recoveryIv) },
    recoveryKey,
    base64ToBytes(recoveryV2 ? encryptedPrivateKey.slice(3) : encryptedPrivateKey)
  );
  const privateKey = await importVerifiedStaffChatPrivateKey(publicKeyJwk, privateKeyBytes);
  const identity: StaffChatDeviceIdentity = {
    userId,
    deviceKeyId,
    deviceLabel,
    publicKeyJwk,
    privateKey,
    recoveryBackup: { encryptedPrivateKey, recoveryIv },
  };
  await writeStore(DEVICE_STORE, userId, identity);
  return identity;
}
