/**
 * Brand registry: the single source of truth for every brand this app serves.
 * Pure and dependency-free (client + server safe).
 */
import { MPH_BRAND } from './mph';
import { MPS_BRAND } from './mps';
import { BRAND_KEYS, type BrandConfig, type BrandKey } from './types';

export * from './types';
export { MPH_BRAND, MPS_BRAND };

/** This project is the Studio fork: anything without a brand is Studio's. */
export const DEFAULT_BRAND: BrandKey = 'mps';

const REGISTRY: Record<BrandKey, BrandConfig> = {
  mph: MPH_BRAND,
  mps: MPS_BRAND,
};

export const ALL_BRANDS: readonly BrandConfig[] = BRAND_KEYS.map((key) => REGISTRY[key]);

export function isBrandKey(value: unknown): value is BrandKey {
  return typeof value === 'string' && (BRAND_KEYS as readonly string[]).includes(value);
}

/** Normalises any stored or incoming value to a known brand key (legacy/missing → default). */
export function toBrandKey(value: unknown): BrandKey {
  const cleaned = typeof value === 'string' ? value.trim().toLowerCase() : '';
  return isBrandKey(cleaned) ? cleaned : DEFAULT_BRAND;
}

export function getBrand(key?: unknown): BrandConfig {
  return REGISTRY[toBrandKey(key)];
}

/** Extracts a lowercase hostname from a URL, an origin or a bare host. Returns null if invalid. */
export function extractHostname(urlOrHost?: string | null): string | null {
  const trimmed = (urlOrHost || '').trim();
  if (!trimmed || trimmed === 'null') return null;
  try {
    const url = trimmed.includes('://') ? new URL(trimmed) : new URL(`https://${trimmed}`);
    return url.hostname.toLowerCase();
  } catch {
    return null;
  }
}

function hostMatchesDomain(host: string, domain: string): boolean {
  return host === domain || host.endsWith(`.${domain}`);
}

/** Finds the brand that owns a hostname/URL (exact domain or any subdomain), or null. */
export function brandFromHost(urlOrHost?: string | null): BrandKey | null {
  const host = extractHostname(urlOrHost);
  if (!host) return null;
  const match = ALL_BRANDS.find((brand) => brand.domains.some((d) => hostMatchesDomain(host, d)));
  return match ? match.key : null;
}

/** True when the hostname/URL belongs to any registered brand. */
export function isBrandHost(urlOrHost?: string | null): boolean {
  return brandFromHost(urlOrHost) !== null;
}

/** Every brand domain, for CSP frame-ancestors and allowlists. */
export function getAllBrandDomains(): string[] {
  return ALL_BRANDS.flatMap((brand) => [...brand.domains]);
}
