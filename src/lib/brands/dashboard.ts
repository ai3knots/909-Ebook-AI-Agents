/**
 * Dashboard workspaces per brand. Pure and edge-safe (used by proxy.ts, the sidebar and server code).
 *
 * Each dashboard page declares the capability it needs; a brand's workspace only shows (and only
 * lets you open) the pages its capabilities allow. Pages not listed here are open to every brand.
 */
import { BRAND_KEYS, type BrandCapabilities, type BrandKey } from './types';
import { DEFAULT_BRAND, getBrand, isBrandKey } from './index';

export const ACTIVE_BRAND_COOKIE = 'active_brand';

/** Path prefix → capability the active brand needs to open it. */
export const DASHBOARD_ROUTE_REQUIREMENTS: ReadonlyArray<[string, keyof BrandCapabilities]> = [
  ['/conversations', 'aiOutboundCall'],
  ['/batches', 'aiOutboundCall'],
  // The bot hands unreachable leads to sales; brands without AI calls have nothing to hand over.
  ['/sales-queue', 'aiOutboundCall'],
  ['/agent', 'aiOutboundCall'],
  ['/chat-agent', 'aiOutboundCall'],
  ['/chat-to-call', 'aiOutboundCall'],
  // /new-live-chat and /live-stats are open to every brand (call tools hide without aiOutboundCall).
  ['/lead-chats', 'leadChatInbox'],
  ['/chats', 'socialChannels'],
  ['/follow-ups', 'socialChannels'],
  ['/emails', 'adminTools'],
  // Live chat runtime settings are still one shared (MPH) config.
  ['/new-live-chat/settings', 'adminTools'],
  ['/inngest', 'adminTools'],
  ['/system-map', 'adminTools'],
  ['/ip', 'adminTools'],
];

function matchesPrefix(pathname: string, prefix: string): boolean {
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

/** True when the brand's workspace may show this dashboard page. */
export function isRouteAllowedForBrand(pathname: string, brand: BrandKey): boolean {
  const rule = DASHBOARD_ROUTE_REQUIREMENTS.find(([prefix]) => matchesPrefix(pathname, prefix));
  return !rule || getBrand(brand).capabilities[rule[1]];
}

/** Landing page of a brand's workspace (lead-only brands live in the live chat dashboard). */
export function brandHomePath(brand: BrandKey): string {
  return getBrand(brand).capabilities.leadChatInbox ? '/lead-chats' : '/';
}

/** True when a sidebar/nav link should show in the brand's workspace. */
export function isNavLinkVisible(href: string, brand: BrandKey): boolean {
  if (href === '/') return brandHomePath(brand) === '/';
  return isRouteAllowedForBrand(href, brand);
}

/** Brands a session may open. Tokens/users from before multi-brand support = default brand only. */
export function normalizeUserBrands(value: unknown): BrandKey[] {
  const list = Array.isArray(value) ? value.filter(isBrandKey) : [];
  const unique = BRAND_KEYS.filter((key) => list.includes(key));
  return unique.length > 0 ? unique : [DEFAULT_BRAND];
}

/** The workspace to show: the cookie's brand when the user may open it, else their first brand. */
export function resolveActiveBrand(allowed: BrandKey[], cookieValue?: string | null): BrandKey {
  const wanted = (cookieValue || '').trim().toLowerCase();
  return allowed.find((key) => key === wanted) || allowed[0] || DEFAULT_BRAND;
}
