import { NextResponse } from 'next/server';
import { DEFAULT_WIDGET_CONTROLLER_CONFIG } from '@/lib/widgetControllerConfig';
import { getWidgetControllerConfigFast } from '@/services/widget/widgetController.service';

export const dynamic = 'force-dynamic';

const CORS_NO_CACHE_HEADERS: Record<string, string> = {
  'Content-Type': 'application/json; charset=utf-8',
  'Cache-Control': 'private, no-store, no-cache, must-revalidate, max-age=0, s-maxage=0',
  'CDN-Cache-Control': 'no-store',
  'Cloudflare-CDN-Cache-Control': 'no-store',
  Pragma: 'no-cache',
  Expires: '0',
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

export async function OPTIONS() {
  return new NextResponse(null, { status: 200, headers: CORS_NO_CACHE_HEADERS });
}

/**
 * GET /api/widget-mode
 * Public zero-cache health & mode inspection endpoint for dashboard verification.
 */
export async function GET() {
  try {
    const config = await getWidgetControllerConfigFast();
    return NextResponse.json(config, { status: 200, headers: CORS_NO_CACHE_HEADERS });
  } catch (err) {
    console.error('[api/widget-mode] Falling back to default config:', err);
    return NextResponse.json(DEFAULT_WIDGET_CONTROLLER_CONFIG, {
      status: 200,
      headers: CORS_NO_CACHE_HEADERS,
    });
  }
}
