/**
 * The ONE place for how every outgoing email looks: colours, type and company details.
 * Colours follow the main website (orange #f90 on dark). Change a value here and every email follows.
 * Pure and dependency-free; per-send details (advisor, phone, reply-to) come from EmailIdentity instead.
 */
import { MPS_BRAND } from '@/lib/brands/mps';

/**
 * Default (Studio) email colours. The values live in the brand registry (`src/lib/brands`);
 * per-brand emails use `getBrand(key).colors`.
 */
export const EMAIL_COLORS = MPS_BRAND.colors;

export const EMAIL_FONT_STACK =
  "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";

/** Default (Studio) company details; per-brand emails use `getBrand(key).company`. */
export const EMAIL_COMPANY = MPS_BRAND.company;

/** Max content width; 600-650px renders reliably in Gmail, Outlook and mobile clients. */
export const EMAIL_WIDTH_PX = 640;
