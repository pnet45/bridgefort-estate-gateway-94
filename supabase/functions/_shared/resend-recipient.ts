/** Normalize a Resend recipient value to a lowercase email address. */
export function normalizeResendAddress(value: unknown): string {
  if (typeof value !== "string") return "";
  const angleAddress = value.match(/<([^<>]+)>/);
  const candidate = (angleAddress?.[1] || value).trim().replace(/^mailto:/i, "").toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(candidate) ? candidate : "";
}

/** Resend may provide recipients as arrays or delimited strings, with display names. */
export function collectResendAddresses(...values: unknown[]): string[] {
  const addresses = new Set<string>();
  for (const value of values) {
    const entries = Array.isArray(value) ? value : typeof value === "string" ? [value] : [];
    for (const entry of entries) {
      if (typeof entry !== "string") continue;
      const angleMatches = [...entry.matchAll(/<([^<>]+)>/g)];
      const candidates = angleMatches.length
        ? angleMatches.map((match) => match[1])
        : entry.split(/[;,]/);
      for (const candidate of candidates) {
        const normalized = normalizeResendAddress(candidate);
        if (normalized) addresses.add(normalized);
      }
    }
  }
  return [...addresses];
}

/** Return only a recipient that is explicitly assigned to an active mailbox. The transport provider is checked by the caller's active-assignment query. */
export function matchAssignedResendMailbox(recipients: string[], assignedMailboxes: string[]): string | null {
  const assigned = new Set(assignedMailboxes.map((address) => normalizeResendAddress(address)).filter(Boolean));
  return recipients.map(normalizeResendAddress).find((address) => address && assigned.has(address)) || null;
}
