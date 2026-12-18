export function parseSenderMailbox(fromAddress: string): string | null {
  if (/[\r\n]/.test(fromAddress)) return null;
  const match = fromAddress.match(/<([^<>]+)>/);
  const mailbox = (match?.[1] || fromAddress).trim().toLowerCase();
  return /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(mailbox) ? mailbox : null;
}

export function isSafeEmailHeaderValue(value: string): boolean {
  return !/[\r\n]/.test(value);
}
