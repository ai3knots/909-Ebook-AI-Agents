import { brandFromHost, DEFAULT_BRAND, isBrandKey, type BrandKey } from '@/lib/brands';
import { brandFromPreviewPath } from '@/lib/brands/brandSite';

interface ResolveRequestBrandInput {
  request?: Request;
  /** Host page URL the widget runs on (sent by widget.js / the embed iframe). */
  pageUrl?: string | null;
  /** `data-brand` hint from the embed snippet. */
  hint?: unknown;
}

/**
 * Decides which brand a public live chat / widget request belongs to.
 *
 * Order:
 *  0. our own /preview/<brand> test page names the brand in its path;
 *  1. host page URL matched against brand domains (the iframe runs on our own host, so the
 *     page URL is the only reliable signal for chat turns sent from inside it);
 *  2. request Origin / Referer matched against brand domains (direct pings from widget.js);
 *  3. the `data-brand` hint (localhost testing, custom domains not yet registered);
 *  4. the default brand.
 */
export function resolveRequestBrand({ request, pageUrl, hint }: ResolveRequestBrandInput): BrandKey {
  const fromPreview = brandFromPreviewPath(pageUrl) || brandFromPreviewPath(request?.headers.get('referer'));
  if (fromPreview) return fromPreview;

  const fromPage = brandFromHost(pageUrl);
  if (fromPage) return fromPage;

  const fromOrigin =
    brandFromHost(request?.headers.get('origin')) || brandFromHost(request?.headers.get('referer'));
  if (fromOrigin) return fromOrigin;

  const cleanedHint = typeof hint === 'string' ? hint.trim().toLowerCase() : '';
  if (isBrandKey(cleanedHint)) return cleanedHint;

  return DEFAULT_BRAND;
}

export type ExplicitBrandParam =
  | { kind: 'none' }
  | { kind: 'valid'; brand: BrandKey }
  | { kind: 'invalid'; value: string };

/**
 * Reads an explicit `brand` API parameter (e.g. "mph" / "mps"). Missing or empty = none; any other
 * value is invalid, so callers can reject typos instead of silently filing the lead under MPH.
 */
export function parseExplicitBrandParam(value: unknown): ExplicitBrandParam {
  const cleaned = typeof value === 'string' ? value.trim().toLowerCase() : '';
  if (!cleaned) return { kind: 'none' };
  return isBrandKey(cleaned) ? { kind: 'valid', brand: cleaned } : { kind: 'invalid', value: String(value) };
}
