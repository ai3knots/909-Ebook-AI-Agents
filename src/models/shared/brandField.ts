import { BRAND_KEYS, DEFAULT_BRAND } from '@/lib/brands';

/**
 * Mongoose field for the brand a document belongs to. Shared by every brand-scoped model.
 * Legacy documents without the field are MPH (see scripts/backfill_brand_mph.ts).
 */
export const BRAND_SCHEMA_FIELD = {
  type: String,
  enum: [...BRAND_KEYS],
  default: DEFAULT_BRAND,
  index: true,
};

/** Mongoose field for the brands a dashboard user may work in. */
export const USER_BRANDS_SCHEMA_FIELD = {
  type: [{ type: String, enum: [...BRAND_KEYS] }],
  default: [DEFAULT_BRAND],
};
