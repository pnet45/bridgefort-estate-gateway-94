export const GMAIL_API_URL = 'https://gmail.googleapis.com/gmail/v1';

export class GmailApiRateLimitError extends Error {
  readonly status = 429;
  readonly retryAt: string;

  constructor(message: string, retryAt: string) {
    super(message);
    this.name = "GmailApiRateLimitError";
    this.retryAt = retryAt;
  }
}

function gmailRetryAt(response: Response, body: string) {
  const header = response.headers.get("Retry-After");
  if (header) {
    const seconds = Number(header);
    const timestamp = Number.isFinite(seconds)
      ? Date.now() + Math.max(0, seconds) * 1000
      : Date.parse(header);
    if (Number.isFinite(timestamp)) return new Date(timestamp).toISOString();
  }

  const retryDelay = body.match(/"retryDelay"\s*:\s*"([0-9]+(?:\.[0-9]+)?)(s|ms)"/i);
  if (retryDelay) {
    const amount = Number(retryDelay[1]);
    const multiplier = retryDelay[2].toLowerCase() === "ms" ? 1 : 1000;
    return new Date(Date.now() + amount * multiplier).toISOString();
  }

  const retryDate = body.match(/retry\s+after\s*[:=]?\s*["']?((?:20\d{2}-\d{2}-\d{2}[T ]?)?[0-2]?\d:[0-5]\d:[0-5]\d(?:\.\d+)?(?:Z| UTC)?)["']?/i);
  if (retryDate) {
    const parsed = Date.parse(retryDate[1]);
    if (Number.isFinite(parsed)) return new Date(parsed).toISOString();
  }

  // Conservative fallback: stop hammering this identity while Google's
  // quota window recovers. A later Retry-After response can extend it.
  return new Date(Date.now() + 15 * 60 * 1000).toISOString();
}

export class GmailReauthorizationRequired extends Error {
  readonly code = "GMAIL_REAUTHORIZATION_REQUIRED";

  constructor(mailboxEmail: string, googleAccountEmail?: string) {
    super(`Google authorization for ${mailboxEmail}${googleAccountEmail ? ` (${googleAccountEmail})` : ""} has expired or been revoked. Reconnect this mailbox.`);
    this.name = "GmailReauthorizationRequired";
  }
}

export function requireEnv(name: string) {
  const v = Deno.env.get(name);
  if (!v) throw new Error(`${name} is not configured`);
  return v;
}

export async function getValidAccessToken(
  svc: any,
  mailboxEmail: string,
  googleAccountEmail?: string,
  mailboxId?: string,
) {
  let q = svc.from('gmail_oauth_tokens').select('*').eq('email', mailboxEmail).eq('is_active', true);
  if (googleAccountEmail) q = q.eq('google_account_email', googleAccountEmail.trim().toLowerCase());
  if (mailboxId) q = q.eq('mailbox_id', mailboxId);
  const { data: rows, error } = await q.order('updated_at', { ascending: false }).limit(1);
  if (error) throw new Error(`Failed to read Gmail token: ${error.message}`);
  const tokenRow = rows?.[0];
  if (!tokenRow) throw new Error(`Gmail connection for ${mailboxEmail}${googleAccountEmail ? ` (${googleAccountEmail})` : ''} is not connected`);

  const expiresAt = new Date(tokenRow.expires_at as string).getTime();
  if (expiresAt - Date.now() >= 60000) return tokenRow.access_token as string;

  const clientId = requireEnv('GOOGLE_CLIENT_ID');
  const clientSecret = requireEnv('GOOGLE_CLIENT_SECRET');
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: clientId, client_secret: clientSecret, refresh_token: tokenRow.refresh_token as string, grant_type: 'refresh_token' }),
  });
  const refreshed = await res.json();
  if (!res.ok) {
    const errorCode = String(refreshed?.error || "").toLowerCase();
    if (errorCode === "invalid_grant") {
      // A revoked/expired refresh token cannot recover by retrying. Mark only
      // this exact mailbox + Google identity inactive so the scheduled importer
      // stops retrying it and the mailbox picker offers an explicit reconnect.
      const { error: deactivateError } = await svc
        .from("gmail_oauth_tokens")
        .update({ is_active: false, updated_at: new Date().toISOString() })
        .eq("id", tokenRow.id as string)
        .eq("is_active", true);
      if (deactivateError) {
        throw new Error(`Google authorization expired, but the connection could not be marked inactive: ${deactivateError.message}`);
      }
      throw new GmailReauthorizationRequired(mailboxEmail, googleAccountEmail);
    }
    throw new Error(`Failed to refresh Gmail token [${res.status}]: ${refreshed?.error_description || refreshed?.error || "Google token endpoint rejected the request"}`);
  }
  const { error: saveError } = await svc.from('gmail_oauth_tokens')
    .update({ access_token: refreshed.access_token, expires_at: new Date(Date.now() + refreshed.expires_in * 1000).toISOString() })
    .eq('id', tokenRow.id as string);
  if (saveError) throw new Error(`Failed to save refreshed Gmail access token: ${saveError.message}`);
  return refreshed.access_token as string;
}

export async function gmailFetch(
  svc: any,
  mailboxEmail: string,
  path: string,
  init: RequestInit = {},
  googleAccountEmail?: string,
  mailboxId?: string,
  accessTokenOverride?: string,
) {
  const accessToken = accessTokenOverride || await getValidAccessToken(svc, mailboxEmail, googleAccountEmail, mailboxId);
  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${accessToken}`);
  if (init.body && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json');
  const res = await fetch(`${GMAIL_API_URL}${path}`, { ...init, headers });
  const text = await res.text();
  if (res.status === 429) {
    throw new GmailApiRateLimitError(
      `Gmail API [429]: ${text}`,
      gmailRetryAt(res, text),
    );
  }
  if (!res.ok) throw new Error(`Gmail API [${res.status}]: ${text}`);
  return text ? JSON.parse(text) : {};
}

export function b64UrlDecode(input: string) {
  const s = input.replace(/-/g, '+').replace(/_/g, '/');
  const pad = s.length % 4 === 0 ? '' : '='.repeat(4 - (s.length % 4));
  const b = atob(s + pad);
  const out = new Uint8Array(b.length);
  for (let i = 0; i < b.length; i++) out[i] = b.charCodeAt(i);
  return out;
}

export function b64UrlEncode(bytes: Uint8Array) {
  let b = '';
  bytes.forEach(x => b += String.fromCharCode(x));
  return btoa(b).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

export function decodeBody(data?: string) {
  if (!data) return '';
  try { return new TextDecoder().decode(b64UrlDecode(data)); } catch { return ''; }
}

export function walkParts(part: any, out: any[]) {
  if (!part) return;
  out.push({ mimeType: part.mimeType, filename: part.filename, body: part.body });
  if (Array.isArray(part.parts)) part.parts.forEach((p: any) => walkParts(p, out));
}

export function extractEmailAddress(value = '') {
  const match = value.match(/<([^<>\s]+@[^<>\s]+)>/);
  if (match?.[1]) return match[1].trim().toLowerCase();
  const plain = value.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i);
  return plain?.[0]?.trim().toLowerCase() || '';
}

export function extractEmailAddresses(value = '') {
  return value
    .split(',')
    .map(part => extractEmailAddress(part))
    .filter(Boolean);
}

export function stripHtml(value = '') {
  return value
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<br\s*\/?\s*>/gi, '\n')
    .replace(/<\/(p|div|li|h[1-6])>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/\s+\n/g, '\n')
    .replace(/\n\s+/g, '\n')
    .trim();
}

export function gmailLabelsToFolder(labels: string[] = []) {
  if (labels.includes('TRASH')) return 'trash';
  if (labels.includes('SPAM')) return 'spam';
  if (labels.includes('DRAFT')) return 'drafts';
  if (labels.includes('SENT')) return 'sent';
  if (labels.includes('INBOX')) return 'inbox';
  return 'archive';
}

export function parseMessage(msg: any) {
  const h: Record<string, string> = {};
  (msg.payload?.headers || []).forEach((x: any) => h[x.name.toLowerCase()] = x.value);
  const parts: any[] = [];
  walkParts(msg.payload, parts);
  const html = parts.find(p => p.mimeType === 'text/html' && p.body?.data);
  const text = parts.find(p => p.mimeType === 'text/plain' && p.body?.data);
  const htmlBody = decodeBody(html?.body?.data);
  const textBody = decodeBody(text?.body?.data);
  return {
    id: msg.id,
    threadId: msg.threadId,
    labelIds: msg.labelIds || [],
    snippet: msg.snippet || '',
    internalDate: msg.internalDate,
    from: h.from || '',
    to: h.to || '',
    cc: h.cc || '',
    bcc: h.bcc || '',
    subject: h.subject || '(No Subject)',
    date: h.date || '',
    text: textBody,
    html: htmlBody,
    body: textBody || stripHtml(htmlBody) || msg.snippet || '',
    attachments: parts.filter(p => p.filename && p.body?.attachmentId).map(p => ({ id: p.body.attachmentId, filename: p.filename, content_type: p.mimeType, size: p.body.size || 0 })),
  };
}
