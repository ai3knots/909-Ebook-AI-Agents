import { cookies } from 'next/headers';
import { getSessionUser } from '@/lib/auth';
import { DEFAULT_BRAND, toBrandKey, type BrandKey } from '@/lib/brands';
import { ACTIVE_BRAND_COOKIE, normalizeUserBrands, resolveActiveBrand } from '@/lib/brands/dashboard';

export interface ActiveBrandContext {
  /** Workspace being viewed. */
  active: BrandKey;
  /** Workspaces this user may switch between. */
  allowed: BrandKey[];
  signedIn: boolean;
}

/**
 * The dashboard workspace of the current request (server components, actions, route handlers).
 * Signed-out visitors of public dashboard pages see the default brand only.
 */
export async function getActiveBrandContext(): Promise<ActiveBrandContext> {
  const user = await getSessionUser();
  if (!user) return { active: DEFAULT_BRAND, allowed: [DEFAULT_BRAND], signedIn: false };
  const allowed = normalizeUserBrands(user.brands);
  const cookieStore = await cookies();
  const active = resolveActiveBrand(allowed, cookieStore.get(ACTIVE_BRAND_COOKIE)?.value);
  return { active, allowed, signedIn: true };
}

export async function getActiveBrand(): Promise<BrandKey> {
  return (await getActiveBrandContext()).active;
}

/** True when the current user may see a document stamped with this brand (missing = default). */
export async function canViewBrand(docBrand: unknown): Promise<boolean> {
  const { allowed } = await getActiveBrandContext();
  return allowed.includes(toBrandKey(docBrand));
}
