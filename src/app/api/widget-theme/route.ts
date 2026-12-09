import { NextResponse } from 'next/server';
import { resolveRequestBrand } from '@/services/brand/resolveRequestBrand';
import { widgetLauncherTheme } from '@/lib/brands/widgetTheme';

/**
 * GET /api/widget-theme?brand=mps&pageUrl=...
 * Public: public/widget.js calls it from the host site to draw the launcher in the brand's colours.
 * The brand comes from the host page domain first, then the `brand` hint, else MPH.
 */
const HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Cache-Control': 'public, max-age=300',
  Vary: 'Origin',
};

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const brand = resolveRequestBrand({
    request,
    pageUrl: searchParams.get('pageUrl') || undefined,
    hint: searchParams.get('brand') || undefined,
  });
  return NextResponse.json(widgetLauncherTheme(brand), { headers: HEADERS });
}

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: HEADERS });
}
