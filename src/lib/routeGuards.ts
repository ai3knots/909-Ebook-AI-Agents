import { NextResponse } from 'next/server';

/**
 * Guards diagnostic, test, and internal inspection endpoints so they cannot be
 * invoked in production unless explicitly enabled via `ENABLE_DEBUG_ROUTES=true`.
 */
export function requireDebugRoute(): NextResponse | null {
  const isProd = process.env.NODE_ENV === 'production';
  const explicitlyEnabled = process.env.ENABLE_DEBUG_ROUTES === 'true';

  if (isProd && !explicitlyEnabled) {
    return NextResponse.json(
      {
        success: false,
        error: 'This diagnostic endpoint is disabled in production.',
      },
      { status: 403 }
    );
  }

  return null;
}

