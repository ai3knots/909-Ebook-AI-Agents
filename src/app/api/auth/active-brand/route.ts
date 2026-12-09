import { NextResponse } from 'next/server';
import { getActiveBrandContext } from '@/lib/activeBrand';
import { isBrandKey } from '@/lib/brands';
import { ACTIVE_BRAND_COOKIE, brandHomePath } from '@/lib/brands/dashboard';

/**
 * POST /api/auth/active-brand { brand: "mph" | "mps" }
 * Switches the dashboard workspace, only to a brand the signed-in user may open.
 */
export async function POST(request: Request) {
  const { allowed, signedIn } = await getActiveBrandContext();
  if (!signedIn) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const body = await request.json().catch(() => ({}));
  const brand = typeof body?.brand === 'string' ? body.brand.trim().toLowerCase() : '';
  if (!isBrandKey(brand) || !allowed.includes(brand)) {
    return NextResponse.json({ error: 'You do not have access to that brand.' }, { status: 403 });
  }

  const res = NextResponse.json({ success: true, brand, home: brandHomePath(brand) });
  res.cookies.set(ACTIVE_BRAND_COOKIE, brand, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: 30 * 24 * 60 * 60,
  });
  return res;
}
