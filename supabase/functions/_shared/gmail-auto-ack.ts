/**
 * Returns true when Gmail reports that a specific message resource no longer
 * exists. Call this only around messages.get; a 404 from history.get has a
 * different meaning (an expired history checkpoint).
 */
export function isMissingGmailMessageError(error: unknown): boolean {
  const message = String((error as { message?: unknown } | null)?.message || error || "");
  return /Gmail API\s*\[404\]/i.test(message);
}


/**
 * A Gmail mailbox identity can be connected to multiple Bridgefort aliases.
 * Gmail history is account-wide, so processing each alias would send duplicate
 * acknowledgements for the same underlying message. Keep one worker token per
 * Google identity; callers should provide tokens in their preferred stable
 * order (the worker orders by updated_at ascending).
 */
export function uniqueGmailAutoAckAccounts<T extends {
  email?: string | null;
  google_account_email?: string | null;
}>(tokens: T[]): T[] {
  const seen = new Set<string>();
  return tokens.filter((token) => {
    const identity = String(token.google_account_email || token.email || "")
      .trim()
      .toLowerCase();
    if (!identity || seen.has(identity)) return false;
    seen.add(identity);
    return true;
  });
}
