/** Stable provider idempotency key for a Resend inbound acknowledgement. */
export function resendInboundAckIdempotencyKey(providerMessageId: string): string {
  const id = String(providerMessageId || "").trim();
  if (!id) throw new Error("A provider message ID is required for an acknowledgement idempotency key.");
  return "bridgefort-inbound-ack-" + id;
}

/** Detect whether a Gmail thread already contains the acknowledgement for this source message. */
export function gmailThreadHasAutoAck(
  messages: Array<{ payload?: { headers?: Array<{ name?: string; value?: string }> } }>,
  sourceMessageId: string,
): boolean {
  const sourceId = String(sourceMessageId || "").trim();
  if (!sourceId) return false;
  return messages.some((message) =>
    (message.payload?.headers || []).some((header) =>
      String(header.name || "").toLowerCase() === "x-bridgefort-auto-ack-id" &&
      String(header.value || "").trim() === sourceId
    )
  );
}
