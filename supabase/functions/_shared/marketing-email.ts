export type MarketingUnsubscribeToken = { token: string; tokenHash: string };

const encoder = new TextEncoder();

export async function createMarketingUnsubscribeToken(): Promise<MarketingUnsubscribeToken> {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  let binary = "";
  bytes.forEach((byte) => binary += String.fromCharCode(byte));
  const token = btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(token));
  const tokenHash = Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
  return { token, tokenHash };
}

export function buildMarketingUnsubscribeUrl(supabaseUrl: string, token: string): string {
  return supabaseUrl.replace(/\/$/, "") + "/functions/v1/marketing-unsubscribe?token=" + encodeURIComponent(token);
}

function escapeAttribute(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

export function appendMarketingUnsubscribe(html: string, unsubscribeUrl: string): string {
  if (html.includes('data-bridgefort-unsubscribe="true"')) return html;
  const footer = '<div data-bridgefort-unsubscribe="true" style="margin:28px auto 0;padding:16px 12px;border-top:1px solid #eadcf6;text-align:center;color:#786b82;font:12px/1.6 Arial,Helvetica,sans-serif"><p style="margin:0 0 6px">You are receiving this marketing email because you have a Bridgefort account, enquiry or newsletter subscription.</p><p style="margin:0"><a href="' + escapeAttribute(unsubscribeUrl) + '" style="color:#5b2a86;text-decoration:underline;font-weight:700">Unsubscribe from marketing emails</a></p></div>';
  const bodyClose = html.toLowerCase().lastIndexOf("</body>");
  if (bodyClose >= 0) return html.slice(0, bodyClose) + footer + html.slice(bodyClose);
  return html + footer;
}

export function marketingUnsubscribeHeaders(unsubscribeUrl: string): Record<string, string> {
  return {
    "List-Unsubscribe": "<" + unsubscribeUrl + ">",
    "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
  };
}

export function marketingUnsubscribeText(unsubscribeUrl: string): string {
  return "You are receiving this marketing email because you have a Bridgefort account, enquiry or newsletter subscription.\nUnsubscribe: " + unsubscribeUrl;
}
