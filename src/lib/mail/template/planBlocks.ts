import { escapeHtml } from '@/lib/shared/format';
import { EMAIL_COLORS as C } from './brand';
import { bulletList } from './blocks';

/**
 * Plan-presentation blocks shared by the proposal emails (publishing, ghostwriting, marketing).
 * Same text-in / escaped-out rule as blocks.ts; parameters named *Html take block markup.
 */

export interface PlanCardInput {
  title: string;
  /** Simple deliverables list. Ignored when bodyHtml is given. */
  features?: string[];
  /** Rich card body (e.g. marketing feature details) instead of the simple list. */
  bodyHtml?: string;
  /** Small label above the title, e.g. "Most popular & complete". */
  badge?: string;
  /** Omit to hide the price (price_visible false). */
  price?: string;
  priceNote?: string;
  featuresTitle?: string;
  /** Featured plans get the dark header and orange border; others a light header. */
  featured?: boolean;
}

/** One plan with its price and deliverables. */
export function planCard(p: PlanCardInput): string {
  const head = p.featured
    ? { bg: C.dark, title: C.onDark, border: `2px solid ${C.primary}` }
    : { bg: C.highlightBg, title: C.heading, border: `1px solid ${C.highlightBorder}` };
  const badge = p.badge
    ? `<div style="display:inline-block;margin-bottom:6px;background:${C.primary};color:${C.onPrimary};font-size:10px;font-weight:900;text-transform:uppercase;padding:3px 8px;border-radius:8px;">${escapeHtml(p.badge)}</div>`
    : '';
  const price = p.price
    ? `<span style="display:inline-block;white-space:nowrap;background:${C.primary};color:${C.onPrimary};font-weight:900;font-size:16px;padding:5px 12px;border-radius:16px;">${escapeHtml(p.price)}${p.priceNote ? ` <span style="font-size:11px;font-weight:700;">${escapeHtml(p.priceNote)}</span>` : ''}</span>`
    : '';
  const featuresTitle = p.featuresTitle
    ? `<div style="margin-bottom:10px;font-size:12px;font-weight:700;color:${C.muted};text-transform:uppercase;letter-spacing:0.5px;">${escapeHtml(p.featuresTitle)}</div>`
    : '';
  const body = p.bodyHtml ?? bulletList(p.features || []);
  return `<div style="margin:0 0 20px 0;border:${head.border};border-radius:10px;overflow:hidden;background:${C.cardBg};">
    <div style="background:${head.bg};padding:16px 18px;">
      <table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%"><tr>
        <td valign="middle">${badge}<div style="color:${head.title};font-size:17px;font-weight:800;">${escapeHtml(p.title)}</div></td>
        <td align="right" valign="middle">${price}</td>
      </tr></table>
    </div>
    <div style="padding:16px 18px;">${featuresTitle}${body}</div>
  </div>`;
}

/** Centered section heading, e.g. "Select Your Publishing Plan". */
export function heading(text: string): string {
  return `<div style="margin:0 0 18px 0;color:${C.heading};font-size:17px;font-weight:800;text-align:center;">${escapeHtml(text)}</div>`;
}

/** One feature with a description and its expected outcome (marketing plans). */
export function featureDetail(title: string, description: string, outcome?: string): string {
  const outcomeHtml = outcome
    ? `<div style="margin:6px 0 0 18px;padding:6px 10px;background:${C.panelBg};border-left:3px solid ${C.primary};border-radius:4px;font-size:12px;">
        <strong style="color:${C.heading};">Expected Outcome:</strong> <span style="color:${C.muted};">${escapeHtml(outcome)}</span>
      </div>`
    : '';
  return `<div style="margin:0 0 14px 0;">
    <div style="color:${C.heading};font-size:14px;font-weight:700;"><span style="color:${C.primaryText};margin-right:4px;">&#10003;</span> ${escapeHtml(title)}</div>
    <div style="margin-top:4px;padding-left:18px;color:${C.text};font-size:13px;line-height:1.55;">${escapeHtml(description)}</div>
    ${outcomeHtml}
  </div>`;
}

/** Short one-line callout inside a card, e.g. "Book Publishing is included complimentary". */
export function banner(text: string): string {
  return `<div style="margin:0 0 14px 0;padding:8px 12px;background:${C.highlightBg};border:1px solid ${C.highlightBorder};border-radius:6px;color:${C.highlightText};font-size:12px;font-weight:700;">&#10003; ${escapeHtml(text)}</div>`;
}
