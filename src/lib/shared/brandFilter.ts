import { ALL_BRANDS, DEFAULT_BRAND, toBrandKey, type BrandCapabilities, type BrandKey } from '@/lib/brands';

/**
 * Mongo filter that scopes a query to one brand.
 * The default brand also matches legacy documents that have no `brand` field
 * (`null` matches a missing field), so MPH data stays visible before and after the backfill.
 */
export function brandFilter(brand: BrandKey | string | null | undefined): Record<string, unknown> {
  const key = toBrandKey(brand);
  if (key === DEFAULT_BRAND) return { brand: { $in: [DEFAULT_BRAND, null] } };
  return { brand: key };
}

/** Brand of a stored document (missing/legacy → default brand). */
export function docBrand(doc: { brand?: unknown } | null | undefined): BrandKey {
  return toBrandKey(doc?.brand);
}

/**
 * Mongo filter matching documents of every brand that has a capability (e.g. `aiCallOnSignup`),
 * including legacy unbranded documents when the default brand has it.
 */
export function brandsWithCapabilityFilter(capability: keyof BrandCapabilities): Record<string, unknown> {
  const keys: Array<BrandKey | null> = ALL_BRANDS.filter((b) => b.capabilities[capability]).map((b) => b.key);
  if (keys.includes(DEFAULT_BRAND)) keys.push(null);
  return { brand: { $in: keys } };
}
