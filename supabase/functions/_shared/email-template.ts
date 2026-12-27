const WEBSITE = "https://www.bridgeforthomes.com";
const CONTACT_EMAIL = "info@bridgeforthomes.com";
const SALES_EMAIL = "sales@bridgeforthomes.com";
const PHONE_1 = "+234 803 062 4059";
const PHONE_2 = "+234 807 071 0688";

export const escapeHtml = (value: string) => String(value ?? "")
  .replace(/&/g, "&amp;")
  .replace(/</g, "&lt;")
  .replace(/>/g, "&gt;")
  .replace(/"/g, "&quot;")
  .replace(/'/g, "&#039;");

const extractBody = (html: string) => {
  const match = html.match(/<body[^>]*>([\s\S]*?)<\/body>/i);
  return match?.[1]?.trim() || html;
};

export function bridgefortEmail(
  contentHtml: string,
  options: { preheader?: string; ctaLabel?: string; ctaUrl?: string; tagline?: string; footerSlogan?: string; showCta?: boolean } = {},
) {
  const body = extractBody(contentHtml);
  const preheader = escapeHtml(options.preheader || "Bridgefort Homes Development Ltd.");
  const ctaLabel = escapeHtml(options.ctaLabel || "Explore Our Properties");
  const ctaUrl = escapeHtml(options.ctaUrl || `${WEBSITE}/properties`);
  const tagline = escapeHtml(options.tagline || "BRINGING YOUR DREAMS HOME");
  const footerSlogan = escapeHtml(options.footerSlogan || "Bringing your dreams home.");
  const hasExistingButton = /display\s*:\s*inline-block[\s\S]{0,500}background\s*:/i.test(body);
  const showCta = options.showCta !== false;

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="x-apple-disable-message-reformatting">
<title>Bridgefort Homes Development Ltd</title>
<style>
.bf-content a{color:#5b2a86;text-decoration:underline;}
.bf-content h1,.bf-content h2,.bf-content h3{color:#3b2057;line-height:1.25;}
.bf-content p{line-height:1.7;}
.bf-content table{max-width:100%;}
@media only screen and (max-width:680px){
  .bf-shell{width:100%!important;border-radius:0!important}
  .bf-content{padding:24px 18px!important}
  .bf-message-card{padding:22px 18px!important;border-radius:12px!important}
  .bf-header{padding:14px 18px 10px!important}
  .bf-footer{padding:24px 18px!important}
  .bf-cta{display:block!important;width:auto!important}
  .bf-cta a{display:block!important}
  .bf-content a{overflow-wrap:anywhere!important}
}
</style>
</head>
<body style="margin:0;padding:0;background:#f4f0fa;font-family:Arial,Helvetica,sans-serif;color:#25212b;">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;">${preheader}</div>
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background:#f4f0fa;">
<tr><td align="center" style="padding:28px 12px;">
<table role="presentation" class="bf-shell" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width:680px;background:#fff;border-radius:18px;overflow:hidden;box-shadow:0 8px 30px rgba(72,37,105,.12);">
<tr><td class="bf-header" style="background:#fff;padding:14px 18px 10px;text-align:center;">
<img src="https://www.bridgeforthomes.com/images/bridgefort-logo-2027.webp" width="260" alt="Bridgefort Homes Development Ltd — Bringing your dreams home" style="display:block;width:100%;max-width:260px;height:auto;margin:0 auto;border:0;outline:none;text-decoration:none;" />
</td></tr>
<tr><td style="background:#5b2a86;padding:10px 18px;text-align:center;color:#fff;font-size:11px;font-weight:700;letter-spacing:1.2px;">${tagline}</td></tr>
<tr><td class="bf-content" style="padding:30px 28px 24px;background:#faf8fc;">
<div class="bf-message-card" style="background:#fff;border:1px solid #eee6f5;border-radius:14px;padding:28px 26px;box-shadow:0 3px 14px rgba(59,32,87,.06);border-top:4px solid #d5a52a;">
${body}
</div>
<!-- CTA is supplied by the message when it already has a button; otherwise the shared default is shown. -->
${!showCta || hasExistingButton ? "" : `<table role="presentation" cellspacing="0" cellpadding="0" border="0" style="margin:28px auto 8px;"><tr><td class="bf-cta" style="border-radius:9px;background:#5b2a86;text-align:center;"><a href="${ctaUrl}" style="display:inline-block;padding:14px 25px;color:#fff;text-decoration:none;font-size:15px;font-weight:700;">${ctaLabel}</a></td></tr></table>`}
</td></tr>
<tr><td class="bf-footer" style="background:#3b2057;padding:26px 24px;text-align:center;color:#fff;">
<div style="font-size:16px;font-weight:800;">Bridgefort Homes Development Ltd.</div>
<div style="margin-top:5px;font-size:13px;color:#e9ddf3;">${footerSlogan}</div>
<div style="margin-top:15px;font-size:12px;line-height:1.8;color:#e9ddf3;">
For more information visit <a href="${WEBSITE}" style="color:#fff;text-decoration:underline;">www.bridgeforthomes.com</a><br>
<a href="mailto:${CONTACT_EMAIL}" style="color:#fff;text-decoration:none;">${CONTACT_EMAIL}</a> &nbsp;|&nbsp;
<a href="mailto:${SALES_EMAIL}" style="color:#fff;text-decoration:none;">${SALES_EMAIL}</a><br>
${PHONE_1} &nbsp;|&nbsp; ${PHONE_2}
</div>
<table role="presentation" cellspacing="0" cellpadding="0" border="0" style="margin:18px auto 0;"><tr>
<td style="padding:0 4px;"><a href="https://web.facebook.com/people/Bridgefort-Homes/61591513100267/" style="display:inline-block;width:28px;height:28px;line-height:28px;border-radius:50%;background:#fff;color:#3b2057;text-decoration:none;font-size:11px;font-weight:800;">f</a></td>
<td style="padding:0 4px;"><a href="https://instagram.com/bridgeforthomes" style="display:inline-block;width:28px;height:28px;line-height:28px;border-radius:50%;background:#fff;color:#3b2057;text-decoration:none;font-size:10px;font-weight:800;">ig</a></td>
<td style="padding:0 4px;"><a href="https://x.com/bridgeforthomes" style="display:inline-block;width:28px;height:28px;line-height:28px;border-radius:50%;background:#fff;color:#3b2057;text-decoration:none;font-size:11px;font-weight:800;">X</a></td>
<td style="padding:0 4px;"><a href="https://www.linkedin.com/in/bridgeforthomes/" style="display:inline-block;width:28px;height:28px;line-height:28px;border-radius:50%;background:#fff;color:#3b2057;text-decoration:none;font-size:9px;font-weight:800;">in</a></td>
<td style="padding:0 4px;"><a href="https://tiktok.com/@bridgeforthomes" style="display:inline-block;width:28px;height:28px;line-height:28px;border-radius:50%;background:#fff;color:#3b2057;text-decoration:none;font-size:9px;font-weight:800;">tt</a></td>
<td style="padding:0 4px;"><a href="https://youtube.com/@bridgeforthomes" style="display:inline-block;width:28px;height:28px;line-height:28px;border-radius:50%;background:#fff;color:#3b2057;text-decoration:none;font-size:9px;font-weight:800;">yt</a></td>
</tr></table>
<div style="margin-top:14px;font-size:11px;color:#d8c9e4;">Follow @bridgeforthomes</div>
<div style="margin-top:12px;font-size:10px;color:#cdbddd;">© ${new Date().getFullYear()} Bridgefort Homes Development Ltd. All rights reserved.</div>
</td></tr>
</table>
</td></tr></table>
</body></html>`;
}

export const bridgefortTextFooter = `
---
Bridgefort Homes Development Ltd.
Bringing your dreams home.
www.bridgeforthomes.com
info@bridgeforthomes.com | sales@bridgeforthomes.com
+234 803 062 4059 | +234 807 071 0688
Follow @bridgeforthomes:
Facebook: https://web.facebook.com/people/Bridgefort-Homes/61591513100267/
Instagram: https://instagram.com/bridgeforthomes
X: https://x.com/bridgeforthomes
LinkedIn: https://www.linkedin.com/in/bridgeforthomes/
TikTok: https://tiktok.com/@bridgeforthomes
YouTube: https://youtube.com/@bridgeforthomes
`;
