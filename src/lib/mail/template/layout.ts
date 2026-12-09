import { escapeHtml } from '@/lib/shared/format';
import { EMAIL_COLORS as C, EMAIL_COMPANY as CO, EMAIL_FONT_STACK, EMAIL_WIDTH_PX } from './brand';
import type { EmailIdentity, EmailShellInput } from './types';

/**
 * The fixed frame every email shares: hidden preview line, dark header (MPH badge, name, tagline, active
 * phone), white content card and dark footer. Table layout + inline styles only, so Gmail and Outlook agree.
 */

function renderPreviewLine(text: string): string {
  // Invisible in the body, shown by inboxes next to the subject. The padding stops body text leaking in.
  return `<div style="display:none;max-height:0;overflow:hidden;mso-hide:all;">${escapeHtml(text)}${'&#8204;&nbsp;'.repeat(40)}</div>`;
}

function renderPhonePill(identity: EmailIdentity): string {
  if (!identity.phoneDisplay) return '';
  return `<a href="${escapeHtml(identity.phoneHref)}" style="color:${C.onDark};text-decoration:none;font-size:12px;font-weight:700;padding:6px 12px;border-radius:20px;border:1px solid ${C.primary};display:inline-block;white-space:nowrap;">&#128222; ${escapeHtml(identity.phoneDisplay)}</a>`;
}

function renderHeader(identity: EmailIdentity): string {
  return `<tr><td style="background:${C.dark};padding:24px;border-bottom:4px solid ${C.primary};">
    <table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%"><tr>
      <td valign="middle">
        <table role="presentation" border="0" cellpadding="0" cellspacing="0"><tr>
          <td valign="middle" style="padding-right:12px;">
            <div style="background:${C.primary};color:${C.onPrimary};font-size:18px;font-weight:900;padding:6px 10px;border-radius:6px;letter-spacing:0.5px;">${CO.badge}</div>
          </td>
          <td valign="middle">
            <div style="color:${C.onDark};font-size:17px;font-weight:800;text-transform:uppercase;letter-spacing:-0.3px;">${escapeHtml(CO.displayName)}</div>
            <div style="margin-top:2px;color:${C.primary};font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:1px;">${escapeHtml(CO.tagline)}</div>
          </td>
        </tr></table>
      </td>
      <td align="right" valign="middle">${renderPhonePill(identity)}</td>
    </tr></table>
  </td></tr>`;
}

function renderFooter(footerRef?: string): string {
  const year = new Date().getFullYear();
  const ref = footerRef ? ` &bull; ${escapeHtml(footerRef)}` : '';
  return `<tr><td style="background:${C.dark};padding:24px 20px;text-align:center;border-top:1px solid ${C.darkBorder};">
    <div style="margin:0 0 6px 0;color:${C.onDark};font-size:13px;font-weight:700;">${escapeHtml(CO.legalName)}</div>
    <div style="margin:0 0 10px 0;color:${C.onDarkMuted};font-size:11px;line-height:1.4;">${escapeHtml(CO.blurb)}</div>
    <div style="margin:0 0 10px 0;"><a href="${CO.websiteUrl}" target="_blank" style="color:${C.primary};font-size:12px;font-weight:700;text-decoration:underline;">${CO.websiteLabel}</a></div>
    <div style="margin:0;color:${C.faint};font-size:11px;">&copy; ${year} ${escapeHtml(CO.displayName)}. All rights reserved.${ref}</div>
  </td></tr>`;
}

/** Wraps block HTML in the shared frame. Returns a complete HTML document. */
export function renderEmailShell({ identity, title, previewLine, body, footerRef }: EmailShellInput): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<meta name="color-scheme" content="light">
<title>${escapeHtml(title)}</title>
</head>
<body style="margin:0;padding:20px 10px;background:${C.pageBg};font-family:${EMAIL_FONT_STACK};-webkit-font-smoothing:antialiased;">
${renderPreviewLine(previewLine)}
<table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%" style="max-width:${EMAIL_WIDTH_PX}px;margin:0 auto;background:${C.cardBg};border-radius:12px;overflow:hidden;border:1px solid ${C.cardBorder};">
${renderHeader(identity)}
<tr><td style="padding:28px 24px;color:${C.text};font-size:14px;line-height:1.6;">
${body}
</td></tr>
${renderFooter(footerRef)}
</table>
</body>
</html>`;
}
