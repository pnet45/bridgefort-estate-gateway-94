/**
 * Returns true when Gmail reports that a specific message resource no longer
 * exists. Call this only around messages.get; a 404 from history.get has a
 * different meaning (an expired history checkpoint).
 */
export function isMissingGmailMessageError(error: unknown): boolean {
  const message = String((error as { message?: unknown } | null)?.message || error || "");
  return /Gmail API\s*\[404\]/i.test(message);
}
