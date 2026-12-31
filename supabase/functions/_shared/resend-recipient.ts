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

/** Match only exact recipients from the caller's active mailbox assignments, regardless of which provider transported the inbound message. */
export function matchAssignedResendMailbox(recipients: string[], assignedMailboxes: string[]): string | null {
  const assigned = new Set(assignedMailboxes.map((address) => normalizeResendAddress(address)).filter(Boolean));
  return recipients.map(normalizeResendAddress).find((address) => address && assigned.has(address)) || null;
}


/**
 * Fail-closed loop protection shared by Resend and Gmail auto-acknowledgers.
 * It deliberately excludes automated, bulk, list, internal and self-generated
 * messages. Header input accepts both Resend object payloads and Gmail arrays.
 */
export function shouldSkipAutomatedReply(input: {
  sender: string;
  mailboxAddresses?: string[];
  headers?: Record<string, unknown> | Array<{ name?: string; value?: string }>;
  labels?: string[];
  subject?: string;
  ownedDomains?: string[];
}): boolean {
  const sender = normalizeResendAddress(input.sender);
  if (!sender) return true;

  const mailboxes = new Set((input.mailboxAddresses || []).map(normalizeResendAddress).filter(Boolean));
  if (mailboxes.has(sender)) return true;

  const senderDomain = sender.split("@")[1] || "";
  const ownedDomains = (input.ownedDomains || ["bridgeforthomes.com"]).map((domain) => domain.toLowerCase());
  if (ownedDomains.some((domain) => senderDomain === domain || senderDomain.endsWith("." + domain))) return true;

  const labels = (input.labels || []).map((label) => label.toUpperCase());
  if (labels.some((label) => ["SENT", "DRAFT", "SPAM", "TRASH"].includes(label))) return true;

  const headerMap = new Map<string, string>();
  if (Array.isArray(input.headers)) {
    for (const header of input.headers) {
      if (header?.name) headerMap.set(header.name.toLowerCase(), String(header.value || ""));
    }
  } else if (input.headers && typeof input.headers === "object") {
    for (const [name, value] of Object.entries(input.headers)) {
      headerMap.set(name.toLowerCase(), Array.isArray(value) ? value.join(", ") : String(value ?? ""));
    }
  }
  const header = (name: string) => (headerMap.get(name.toLowerCase()) || "").trim().toLowerCase();

  const autoSubmitted = header("auto-submitted");
  if (autoSubmitted && autoSubmitted !== "no") return true;
  if (header("x-bridgefort-auto-reply") || header("x-bridgefort-auto-ack-id")) return true;
  if (header("x-auto-response-suppress") || header("x-autoreply") || header("x-autorespond") || header("x-loop")) return true;
  if (header("list-id") || header("list-unsubscribe")) return true;
  if (["bulk", "list", "junk"].includes(header("precedence"))) return true;
  if (header("return-path") === "<>") return true;

  const subject = String(input.subject || "").trim().toLowerCase();
  if (/^(automatic reply|auto[- ]?reply|out of office|undeliverable|delivery status notification|failure notice)\b/.test(subject)) return true;
  if (/^(no[-_.]?reply|do[-_.]?not[-_.]?reply|mailer[-_.]?daemon|postmaster|bounce|notifications?)([+@._-]|$)/i.test(sender.split("@")[0])) return true;

  return false;
}
