/**
 * Which website a chat session belongs to. Pure (no server deps), shared by server lists and the
 * dashboard hooks so a brand's dashboards only ever show visitors of that brand's own site.
 */
import { DEFAULT_BRAND, brandFromHost, isBrandKey } from './index';
import type { BrandKey } from './types';

const PREVIEW_PATH = /^\/preview\/([a-z0-9_-]+)\/?$/i;

/**
 * The brand named by our own /preview/<brand> test page. That page runs on the MPH app domain
 * (or localhost), so the path, not the domain, says which brand is being previewed.
 */
export function brandFromPreviewPath(url?: string | null): BrandKey | null {
  if (!url) return null;
  try {
    const key = new URL(url).pathname.match(PREVIEW_PATH)?.[1]?.toLowerCase();
    return isBrandKey(key) ? key : null;
  } catch {
    return null;
  }
}

/** True when the URL is on the brand's own domain, or is its preview page. */
export function isUrlOnBrandSite(url: string | null | undefined, brand: BrandKey): boolean {
  if (!url) return false;
  const preview = brandFromPreviewPath(url);
  if (preview) return preview === brand;
  return brandFromHost(url) === brand;
}

function sessionPageUrls(chat: any): string[] {
  return [chat?.pageUrl, chat?.rawWebhookPayload?.visitor?.pageUrl].filter(
    (u): u is string => typeof u === 'string' && u.trim().length > 0
  );
}

/**
 * Whether a session should appear in the brand's dashboards. The default brand (MPH) keeps every
 * session it owns (it has several historic hosts); other brands only show visitors who were on
 * their own website or preview page.
 */
export function isSessionOnBrandSite(chat: any, brand: BrandKey): boolean {
  if (brand === DEFAULT_BRAND) return true;
  return sessionPageUrls(chat).some((url) => isUrlOnBrandSite(url, brand));
}
