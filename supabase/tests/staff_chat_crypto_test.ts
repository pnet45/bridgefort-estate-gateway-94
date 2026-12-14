/// <reference lib="dom" />
import {
  createStaffChatConversationKey,
  decryptStaffChatFile,
  decryptStaffChatText,
  encryptStaffChatFile,
  encryptStaffChatText,
  importVerifiedStaffChatPrivateKey,
  unwrapStaffChatConversationKey,
  wrapStaffChatConversationKey,
  type StaffChatDeviceIdentity,
} from "../../src/lib/staff-chat-crypto.ts";

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

async function expectReject(operation: Promise<unknown>, message: string) {
  let rejected = false;
  try {
    await operation;
  } catch {
    rejected = true;
  }
  assert(rejected, message);
}

function equalBytes(left: Uint8Array, right: Uint8Array) {
  return left.length === right.length && left.every((value, index) => value === right[index]);
}

Deno.test("v2 staff message ciphertext authenticates its metadata context", async () => {
  const { key } = await createStaffChatConversationKey();
  const messageContext = JSON.stringify(["bridgefort-staff-message", "v2", "conversation-1", "message-1", "sender-1", "text", 1]);
  const encrypted = await encryptStaffChatText(key, "Confidential staff update", messageContext);
  assert(encrypted.ciphertext.startsWith("v2."), "new messages must carry the v2 marker");
  const decrypted = await decryptStaffChatText(key, encrypted.ciphertext, encrypted.iv, messageContext);
  assert(decrypted === "Confidential staff update", "message should decrypt with its original context");
  await expectReject(
    decryptStaffChatText(key, encrypted.ciphertext, encrypted.iv, JSON.stringify(["bridgefort-staff-message", "v2", "conversation-2", "message-1", "sender-1", "text", 1])),
    "message must not decrypt under a different conversation context",
  );
});

Deno.test("legacy staff messages remain readable without AAD", async () => {
  const { key } = await createStaffChatConversationKey();
  const encrypted = await encryptStaffChatText(key, "Legacy message");
  assert(!encrypted.ciphertext.startsWith("v2."), "legacy test payload should use the legacy format");
  const decrypted = await decryptStaffChatText(key, encrypted.ciphertext, encrypted.iv);
  assert(decrypted === "Legacy message", "legacy message should remain readable");
});

Deno.test("v2 staff attachments authenticate file metadata", async () => {
  const { key } = await createStaffChatConversationKey();
  const file = new File(["Bridgefort document"], "minutes.pdf", { type: "application/pdf" });
  const context = JSON.stringify(["bridgefort-staff-attachment", "v2", "conversation-1", "message-2", "minutes.pdf", "application/pdf", 19, 1]);
  const encrypted = await encryptStaffChatFile(key, file, context);
  const decrypted = await decryptStaffChatFile(key, encrypted.encryptedBlob, encrypted.iv, file.type, context);
  assert(await decrypted.text() === "Bridgefort document", "attachment should decrypt with original metadata");
  await expectReject(
    decryptStaffChatFile(key, encrypted.encryptedBlob, encrypted.iv, file.type, JSON.stringify(["bridgefort-staff-attachment", "v2", "conversation-2", "message-2", "minutes.pdf", "application/pdf", 19, 1])),
    "attachment must not decrypt under a different conversation context",
  );
});

Deno.test("legacy staff attachments remain readable", async () => {
  const { key } = await createStaffChatConversationKey();
  const file = new File(["Legacy attachment"], "legacy.txt", { type: "text/plain" });
  const encrypted = await encryptStaffChatFile(key, file);
  const decrypted = await decryptStaffChatFile(key, encrypted.encryptedBlob, encrypted.iv, file.type);
  assert(await decrypted.text() === "Legacy attachment", "legacy attachment should remain readable");
});

Deno.test("device recovery rejects a private key that does not match the registered public key", async () => {
  const matchingPair = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]) as CryptoKeyPair;
  const wrongPair = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]) as CryptoKeyPair;
  const publicKeyJwk = await crypto.subtle.exportKey("jwk", matchingPair.publicKey);
  const matchingPrivate = await crypto.subtle.exportKey("pkcs8", matchingPair.privateKey);
  const wrongPrivate = await crypto.subtle.exportKey("pkcs8", wrongPair.privateKey);
  const restored = await importVerifiedStaffChatPrivateKey(publicKeyJwk, matchingPrivate);
  assert(restored.algorithm.name === "ECDH", "matching device key should restore");
  await expectReject(
    importVerifiedStaffChatPrivateKey(publicKeyJwk, wrongPrivate),
    "recovery must reject a private key that does not match the registered public key",
  );
});

function toBase64(bytes: Uint8Array) {
  return btoa(String.fromCharCode(...bytes));
}

Deno.test("v2 key envelopes bind sender, recipient, conversation and device context", async () => {
  const senderPair = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]) as CryptoKeyPair;
  const recipientPair = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]) as CryptoKeyPair;
  const senderPublicKeyJwk = await crypto.subtle.exportKey("jwk", senderPair.publicKey);
  const recipientPublicKeyJwk = await crypto.subtle.exportKey("jwk", recipientPair.publicKey);
  const sender: StaffChatDeviceIdentity = {
    userId: "sender-user",
    deviceKeyId: "sender-device",
    deviceLabel: "Test sender",
    publicKeyJwk: senderPublicKeyJwk,
    privateKey: senderPair.privateKey,
  };
  const recipient: StaffChatDeviceIdentity = {
    userId: "recipient-user",
    deviceKeyId: "recipient-device",
    deviceLabel: "Test recipient",
    publicKeyJwk: recipientPublicKeyJwk,
    privateKey: recipientPair.privateKey,
  };
  const rawConversationKey = crypto.getRandomValues(new Uint8Array(32));
  const envelope = await wrapStaffChatConversationKey(
    rawConversationKey, sender, recipientPublicKeyJwk, "conversation-3", 4, recipient.deviceKeyId,
  );
  assert(envelope.wrapped_key.startsWith("v2."), "new envelopes must carry the v2 marker");
  const unwrapped = await unwrapStaffChatConversationKey(envelope, recipient, "conversation-3", 4);
  const recovered = new Uint8Array(await crypto.subtle.exportKey("raw", unwrapped));
  assert(equalBytes(rawConversationKey, recovered), "recipient should recover the exact conversation key");
  await expectReject(
    unwrapStaffChatConversationKey(envelope, recipient, "conversation-4", 4),
    "envelope must not unwrap for a different conversation",
  );
  const wrongRecipientPair = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]) as CryptoKeyPair;
  const wrongRecipient: StaffChatDeviceIdentity = {
    ...recipient,
    publicKeyJwk: await crypto.subtle.exportKey("jwk", wrongRecipientPair.publicKey),
    privateKey: wrongRecipientPair.privateKey,
  };
  await expectReject(
    unwrapStaffChatConversationKey(envelope, wrongRecipient, "conversation-3", 4),
    "envelope must not unwrap for a different recipient device",
  );
});

Deno.test("legacy v1 key envelopes remain readable with their original HKDF context", async () => {
  const senderPair = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]) as CryptoKeyPair;
  const recipientPair = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]) as CryptoKeyPair;
  const senderPublicKeyJwk = await crypto.subtle.exportKey("jwk", senderPair.publicKey);
  const recipientPublicKeyJwk = await crypto.subtle.exportKey("jwk", recipientPair.publicKey);
  const recipient: StaffChatDeviceIdentity = {
    userId: "legacy-recipient",
    deviceKeyId: "legacy-device",
    deviceLabel: "Legacy recipient",
    publicKeyJwk: recipientPublicKeyJwk,
    privateKey: recipientPair.privateKey,
  };
  const conversationId = "legacy-conversation";
  const keyVersion = 2;
  const salt = crypto.getRandomValues(new Uint8Array(32));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const rawConversationKey = crypto.getRandomValues(new Uint8Array(32));
  const sharedBits = await crypto.subtle.deriveBits(
    { name: "ECDH", public: recipientPair.publicKey },
    senderPair.privateKey,
    256,
  );
  const hkdfKey = await crypto.subtle.importKey("raw", sharedBits, "HKDF", false, ["deriveKey"]);
  const legacyInfo = new TextEncoder().encode(`bridgefort-staff-chat|v1|${conversationId}|${keyVersion}|${recipient.deviceKeyId}`);
  const wrappingKey = await crypto.subtle.deriveKey(
    { name: "HKDF", hash: "SHA-256", salt, info: legacyInfo },
    hkdfKey,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt"],
  );
  const wrapped = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, wrappingKey, rawConversationKey);
  const legacyEnvelope = {
    wrapped_key: toBase64(new Uint8Array(wrapped)),
    iv: toBase64(iv),
    salt: toBase64(salt),
    sender_public_key_jwk: senderPublicKeyJwk,
  };
  const unwrapped = await unwrapStaffChatConversationKey(legacyEnvelope, recipient, conversationId, keyVersion);
  const recovered = new Uint8Array(await crypto.subtle.exportKey("raw", unwrapped));
  assert(equalBytes(rawConversationKey, recovered), "legacy v1 envelope must still unwrap");
});
