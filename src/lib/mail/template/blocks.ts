import { escapeHtml } from '@/lib/shared/format';
import { EMAIL_COLORS as C, EMAIL_COMPANY as CO } from './brand';
import type { EmailIdentity } from './types';

/**
 * Building blocks for the email body. Every block takes PLAIN TEXT and escapes it, except parameters named
 * *Html, which take markup produced by other blocks. Inline styles only (email clients strip <style>).
 */

const firstNameOf = (name?: string) => (name || '').trim().split(/\s+/)[0] || 'there';

export function greeting(name?: string): string {
  return `<p style="margin:0 0 16px 0;color:${C.heading};font-size:16px;font-weight:700;">Hi ${escapeHtml(firstNameOf(name))},</p>`;
}

export function paragraph(text: string): string {
  return `<p style="margin:0 0 16px 0;color:${C.text};font-size:14px;line-height:1.6;">${escapeHtml(text)}</p>`;
}

export function note(text: string): string {
  return `<p style="margin:0 0 16px 0;color:${C.muted};font-size:12px;line-height:1.5;">${escapeHtml(text)}</p>`;
}

/** Table-based "bulletproof" button: renders as a real button in Gmail and Outlook alike. */
export function button(href: string, label: string): string {
  return `<table role="presentation" border="0" cellpadding="0" cellspacing="0" align="center" style="margin:8px auto 24px auto;"><tr>
    <td align="center" bgcolor="${C.primary}" style="border-radius:28px;background:${C.primary};">
      <a href="${escapeHtml(href)}" target="_blank" style="display:inline-block;padding:14px 32px;color:${C.onPrimary};font-size:15px;font-weight:800;text-decoration:none;border-radius:28px;letter-spacing:0.3px;">${escapeHtml(label)}</a>
    </td>
  </tr></table>`;
}

/** "Call us" button for the active number; nothing when no number is configured. */
export function callButton(identity: EmailIdentity): string {
  if (!identity.phoneDisplay) return '';
  return button(identity.phoneHref, `Call us: ${identity.phoneDisplay}`);
}

/** Light panel with an orange left edge and a heading. */
export function sectionBox(title: string, innerHtml: string): string {
  return `<div style="margin:0 0 24px 0;background:${C.panelBg};border:1px solid ${C.cardBorder};border-left:4px solid ${C.primary};border-radius:8px;padding:18px 20px;">
    <div style="margin:0 0 12px 0;color:${C.heading};font-size:14px;font-weight:800;text-transform:uppercase;letter-spacing:0.5px;">${escapeHtml(title)}</div>
    ${innerHtml}
  </div>`;
}

export interface StepItem {
  title: string;
  desc?: string;
}

/** Numbered steps (dark circles with orange numbers), inside a section box. */
export function steps(title: string, items: StepItem[]): string {
  const rows = items
    .map(
      (s, i) => `<tr>
      <td width="32" valign="top" style="padding-bottom:10px;">
        <div style="background:${C.dark};color:${C.primary};width:24px;height:24px;border-radius:50%;text-align:center;line-height:24px;font-weight:800;font-size:11px;">${i + 1}</div>
      </td>
      <td valign="top" style="padding:2px 0 10px 6px;color:${C.text};font-size:13px;line-height:1.5;">
        <strong style="color:${C.heading};">${escapeHtml(s.title)}</strong>${s.desc ? ` <span style="color:${C.muted};">${escapeHtml(s.desc)}</span>` : ''}
      </td>
    </tr>`
    )
    .join('');
  return sectionBox(title, `<table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%">${rows}</table>`);
}

/** Label / value rows, e.g. plan, invoice and amount. The last row is emphasised when emphasizeLast is set. */
export function detailsBox(rows: Array<[string, string]>, emphasizeLast = false): string {
  const body = rows
    .map(([label, value], i) => {
      const strong = emphasizeLast && i === rows.length - 1;
      const top = i === 0 ? '' : `border-top:1px solid ${C.cardBorder};`;
      return `<tr>
        <td style="padding:10px 0;${top}color:${C.muted};font-size:13px;">${escapeHtml(label)}</td>
        <td align="right" style="padding:10px 0;${top}color:${C.heading};font-size:${strong ? '18px' : '14px'};font-weight:${strong ? '900' : '700'};">${escapeHtml(value)}</td>
      </tr>`;
    })
    .join('');
  return `<div style="margin:0 0 24px 0;border:1px solid ${C.cardBorder};border-radius:10px;padding:6px 18px;">
    <table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%">${body}</table>
  </div>`;
}

/** A titled item with a short description and its own small button, e.g. one onboarding form. */
export function linkItem(title: string, desc: string, href: string, label: string): string {
  return `<div style="margin:0 0 14px 0;border:1px solid ${C.cardBorder};border-radius:10px;padding:16px 18px;">
    <div style="color:${C.heading};font-size:15px;font-weight:800;">${escapeHtml(title)}</div>
    <div style="margin:4px 0 12px 0;color:${C.muted};font-size:13px;line-height:1.5;">${escapeHtml(desc)}</div>
    <a href="${escapeHtml(href)}" target="_blank" style="display:inline-block;padding:9px 18px;background:${C.primary};color:${C.onPrimary};font-size:13px;font-weight:800;text-decoration:none;border-radius:20px;">${escapeHtml(label)}</a>
  </div>`;
}

export function bulletList(items: string[]): string {
  const lis = items.map((t) => `<li style="margin-bottom:4px;">${escapeHtml(t)}</li>`).join('');
  return `<ul style="margin:0;padding-left:20px;color:${C.text};font-size:13px;line-height:1.6;">${lis}</ul>`;
}

/** Warm highlight box (light orange), e.g. assurances or a safety note. */
export function highlightBox(title: string, items: string[]): string {
  const lis = items.map((t) => `<li style="margin-bottom:2px;">${escapeHtml(t)}</li>`).join('');
  return `<div style="margin:0 0 24px 0;background:${C.highlightBg};border:1px solid ${C.highlightBorder};border-radius:10px;padding:16px 20px;">
    <div style="margin:0 0 8px 0;color:${C.highlightText};font-size:14px;font-weight:800;text-transform:uppercase;">${escapeHtml(title)}</div>
    <ul style="margin:0;padding-left:20px;color:${C.highlightText};font-weight:600;font-size:13px;line-height:1.6;">${lis}</ul>
  </div>`;
}

/** Sign-off from the active advisor. */
export function signature(identity: EmailIdentity): string {
  return `<div style="margin-top:8px;padding-top:16px;border-top:1px dashed ${C.divider};">
    <div style="color:${C.muted};font-size:13px;">Warm regards,</div>
    <div style="color:${C.heading};font-weight:800;font-size:15px;margin-top:2px;">${escapeHtml(identity.advisorName)}</div>
    <div style="color:${C.muted};font-size:12px;margin-top:1px;">${escapeHtml(identity.advisorTitle)}</div>
    <div style="color:${C.primaryText};font-weight:800;font-size:13px;text-transform:uppercase;margin-top:2px;">${escapeHtml(CO.legalName)}</div>
    <div style="color:${C.faint};font-size:11px;margin-top:2px;">${escapeHtml(CO.address)}</div>
  </div>`;
}
