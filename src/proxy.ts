import { NextRequest, NextResponse } from 'next/server';
import {
  extractRequestClientIp,
  getIpWhitelistConfig,
  isIpAllowedByList,
} from '@/lib/ipWhitelist';
import { getActiveSessionVersion } from '@/lib/authSession';
import {
  ACTIVE_BRAND_COOKIE,
  brandHomePath,
  isRouteAllowedForBrand,
  normalizeUserBrands,
  resolveActiveBrand,
} from '@/lib/brands/dashboard';

const AUTH_COOKIE_NAME = 'admin_session_token';
const AUTH_SECRET = process.env.AUTH_SECRET || 'crm-voice-agent-auth-secret-key-2026';

// Widget assets, embeds, and external system webhooks that stay PUBLIC even when IP whitelist is enabled
const WIDGET_AND_WEBHOOK_PREFIXES = [
  '/embed',
  '/widget.js',
  '/sw.js',
  '/widget-controller.js',
  '/widget-controller-preview.html',
  '/api/widget-controller',
  '/api/widget-mode',
  '/api/widget-theme',
  '/preview.html',
  '/preview/',
  '/demo',
  '/logo-light.png',
  '/3knotslogo.png',
  '/3knots-icon.png',
  '/icon',
  '/_next',
  '/favicon.ico',
  '/api/chats/upload',
  '/api/uploads',
  '/uploads',
  '/api/chat',
  '/api/chat-to-call',
  '/api/leads/create-chat-lead',
  '/api/leads/signup',
  '/api/chats/save',
  '/api/inngest',
  '/api/webhooks/post-call',
  '/api/tools',
  '/api/calls/initiate-chat-call',
  '/api/webhook/messenger',
  '/api/webhook/messenger-call',
  '/api/webhook/instagram-call',
  '/api/check-approval',
  '/api/validate-card',
  '/api/contracts',
  '/api/send-email',
  '/api/general-email',
  '/api/send-marketing-plan',
  '/api/marketing-plans',
  '/api/email-templates',
  '/api/ghostwriting-plans',
  '/api/send-ghostwriting-plan',
];

// Paths that NEVER require admin cookie authentication
const AUTH_PUBLIC_PREFIXES = [
  ...WIDGET_AND_WEBHOOK_PREFIXES,
  '/login',
  '/api/auth',
  '/api/admin/seed-admin',
  '/chat-to-call',
  '/new-live-chat',
  '/live-stats',
  '/api/new-live-chat',
  '/system-map',
];

function isPublicWidgetOrWebhookPath(pathname: string): boolean {
  // Keep /api/new-live-chat public for widget visitors, while protecting /api/new-live-chat/stream
  if (pathname === '/api/new-live-chat' || pathname === '/api/new-live-chat/') {
    return true;
  }
  return WIDGET_AND_WEBHOOK_PREFIXES.some((prefix) => pathname.startsWith(prefix));
}

interface EdgeSessionPayload {
  brands?: unknown;
}

async function verifyTokenEdge(token: string): Promise<EdgeSessionPayload | null> {
  try {
    if (!token || !token.includes('.')) return null;
    const [dataBase64, signature] = token.split('.');

    const encoder = new TextEncoder();
    const key = await crypto.subtle.importKey(
      'raw',
      encoder.encode(AUTH_SECRET),
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['sign']
    );

    const expectedSigBuffer = await crypto.subtle.sign('HMAC', key, encoder.encode(dataBase64));
    const expectedBase64 = btoa(String.fromCharCode(...new Uint8Array(expectedSigBuffer)))
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '');

    if (signature !== expectedBase64) {
      return null;
    }

    const jsonStr = atob(dataBase64.replace(/-/g, '+').replace(/_/g, '/'));
    const payload = JSON.parse(jsonStr);

    if (payload.exp && payload.exp < Date.now()) {
      return null;
    }

    const activeVersion = await getActiveSessionVersion();
    if (typeof payload.sv !== 'number' || payload.sv !== activeVersion) {
      return null;
    }

    return payload;
  } catch {
    return null;
  }
}

/**
 * Keeps a signed-in user inside their brand workspace: dashboard pages the active brand cannot use
 * (e.g. Voice Calls for a lead-only brand) redirect to that brand's home. API routes scope their own data.
 */
function redirectOutsideWorkspace(request: NextRequest, session: EdgeSessionPayload): NextResponse | null {
  const { pathname } = request.nextUrl;
  if (pathname.startsWith('/api/') || isPublicWidgetOrWebhookPath(pathname)) return null;
  const allowed = normalizeUserBrands(session.brands);
  const active = resolveActiveBrand(allowed, request.cookies.get(ACTIVE_BRAND_COOKIE)?.value);
  const home = brandHomePath(active);
  if (pathname === '/' && home !== '/') return NextResponse.redirect(new URL(home, request.url));
  if (isRouteAllowedForBrand(pathname, active)) return null;
  return NextResponse.redirect(new URL(home, request.url));
}

function buildBlockedIpHtml(clientIp: string): string {
  const safeIp = clientIp || 'Unknown';
  return `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>403 — Access Restricted</title>
    <style>
      body { font-family: system-ui, -apple-system, sans-serif; background: #090d14; color: #f8fafc; margin: 0; min-height: 100vh; display: flex; align-items: center; justify-content: center; padding: 24px; }
      .card { max-width: 440px; width: 100%; background: #111827; border: 1px solid #1f2937; border-radius: 20px; padding: 28px; text-align: center; box-shadow: 0 25px 60px rgba(0,0,0,0.45); }
      .badge { display: inline-block; padding: 4px 12px; border-radius: 999px; background: rgba(239,68,68,0.15); color: #fca5a5; font-size: 12px; font-weight: 700; letter-spacing: 0.04em; text-transform: uppercase; }
      h1 { font-size: 20px; margin: 14px 0 8px; }
      p { color: #94a3b8; font-size: 14px; line-height: 1.5; margin: 0 0 18px; }
      .ip { font-family: ui-monospace, SFMono-Regular, monospace; background: #0f172a; border: 1px solid #334155; padding: 8px 14px; border-radius: 10px; color: #e2e8f0; font-size: 13px; display: inline-block; }
    </style>
  </head>
  <body>
    <div class="card">
      <div class="badge">403 · IP Not Whitelisted</div>
      <h1>Access Restricted</h1>
      <p>Your IP address is not authorized to access this CRM portal. Please contact your administrator to add your IP.</p>
      <div class="ip">Detected IP: ${safeIp.replace(/[<>&"']/g, '')}</div>
    </div>
  </body>
</html>`;
}

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // 1. IP Whitelisting Check (never blocks public chat widget, embeds, or system webhooks)
  if (!isPublicWidgetOrWebhookPath(pathname)) {
    const ipConfig = await getIpWhitelistConfig();
    if (ipConfig.enabled) {
      const clientIp = extractRequestClientIp(request.headers);
      if (!clientIp || !isIpAllowedByList(clientIp, ipConfig.allowedIps)) {
        if (pathname.startsWith('/api/')) {
          return NextResponse.json(
            { error: 'Forbidden: IP address not whitelisted', detectedIp: clientIp || 'unknown' },
            { status: 403 }
          );
        }
        return new NextResponse(buildBlockedIpHtml(clientIp), {
          status: 403,
          headers: { 'Content-Type': 'text/html; charset=utf-8' },
        });
      }
    }
  }

  // 2. Check if route bypasses admin cookie authentication
  const isChangePasswordApi = pathname.startsWith('/api/auth/change-password');
  const isAuthPublic =
    !isChangePasswordApi &&
    AUTH_PUBLIC_PREFIXES.some((prefix) => pathname.startsWith(prefix));
  if (isAuthPublic) {
    const publicToken = request.cookies.get(AUTH_COOKIE_NAME)?.value;
    const publicSession = publicToken ? await verifyTokenEdge(publicToken) : null;
    if (pathname === '/login') {
      if (publicSession) {
        return NextResponse.redirect(new URL('/', request.url));
      }
      return NextResponse.next();
    }
    // Public dashboard pages (e.g. /new-live-chat) still respect a signed-in user's workspace.
    return (publicSession && redirectOutsideWorkspace(request, publicSession)) || NextResponse.next();
  }

  // 3. Validate Session Cookie for protected CRM routes (including /ip and /change-password)
  const token = request.cookies.get(AUTH_COOKIE_NAME)?.value;
  const session = token ? await verifyTokenEdge(token) : null;

  if (!session) {
    if (pathname.startsWith('/api/')) {
      const res = NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
      if (token) res.cookies.delete(AUTH_COOKIE_NAME);
      return res;
    }

    const loginUrl = new URL('/login', request.url);
    if (pathname !== '/') {
      loginUrl.searchParams.set('redirect', pathname);
    }
    const res = NextResponse.redirect(loginUrl);
    if (token) res.cookies.delete(AUTH_COOKIE_NAME);
    return res;
  }

  return redirectOutsideWorkspace(request, session) || NextResponse.next();
}

export const config = {
  matcher: [
    /*
     * Match all request paths except for static files, images, favicons, and media
     */
    '/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|pdf|css|js)$).*)',
  ],
};

