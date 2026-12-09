import { NextResponse } from 'next/server';
import { DEFAULT_WIDGET_CONTROLLER_CONFIG } from '@/lib/widgetControllerConfig';
import { buildWidgetControllerJs } from '@/lib/widgetControllerScriptBuilder';
import { getWidgetControllerConfigFast } from '@/services/widget/widgetController.service';

export const dynamic = 'force-dynamic';

const NO_CACHE_JS_HEADERS: Record<string, string> = {
  'Content-Type': 'application/javascript; charset=utf-8',
  'Cache-Control': 'private, no-store, no-cache, must-revalidate, max-age=0, s-maxage=0',
  'CDN-Cache-Control': 'no-store',
  'Cloudflare-CDN-Cache-Control': 'no-store',
  Pragma: 'no-cache',
  Expires: '0',
  'Access-Control-Allow-Origin': '*',
  'X-Content-Type-Options': 'nosniff',
};

/**
 * GET /api/widget-controller (also rewritten from /widget-controller.js)
 * Always returns HTTP 200 valid JavaScript with the active widget mode baked inline.
 */
export async function GET() {
  try {
    const config = await getWidgetControllerConfigFast();
    const jsPayload = buildWidgetControllerJs(config);
    return new NextResponse(jsPayload, {
      status: 200,
      headers: {
        ...NO_CACHE_JS_HEADERS,
        'X-Widget-Mode': config.activeWidget,
      },
    });
  } catch (err) {
    console.error('[api/widget-controller] Falling back to default JS payload:', err);
    const fallbackJs = buildWidgetControllerJs(DEFAULT_WIDGET_CONTROLLER_CONFIG);
    return new NextResponse(fallbackJs, {
      status: 200,
      headers: {
        ...NO_CACHE_JS_HEADERS,
        'X-Widget-Mode': DEFAULT_WIDGET_CONTROLLER_CONFIG.activeWidget,
      },
    });
  }
}
