import crypto from 'crypto';
import { isBrandHost } from '@/lib/brands';

const AUTH_COOKIE_NAME = 'admin_session_token';
const AUTH_SECRET = process.env.AUTH_SECRET || 'crm-voice-agent-auth-secret-key-2026';

/**
 * Constant-time string comparison for API keys and HMAC signatures.
 */
function safeEqualString(provided: string, expected: string): boolean {
  if (!provided || !expected) return false;
  const bufA = Buffer.from(provided, 'utf8');
  const bufB = Buffer.from(expected, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

/**
 * Verifies the CRM admin_session_token HMAC cookie if present.
 */
function hasValidAdminSessionCookie(request: Request): boolean {
  try {
    const cookieHeader = request.headers.get('cookie') || '';
    const match = cookieHeader
      .split(';')
      .map((c) => c.trim())
      .find((c) => c.startsWith(`${AUTH_COOKIE_NAME}=`));
    if (!match) return false;

    const token = decodeURIComponent(match.slice(AUTH_COOKIE_NAME.length + 1));
    if (!token || !token.includes('.')) return false;

    const [dataBase64, signature] = token.split('.');
    const expectedSig = crypto
      .createHmac('sha256', AUTH_SECRET)
      .update(dataBase64)
      .digest('base64')
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '');

    if (!safeEqualString(signature, expectedSig)) return false;

    const payload = JSON.parse(
      Buffer.from(dataBase64.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8')
    );
    if (payload.exp && payload.exp < Date.now()) return false;

    return true;
  } catch {
    return false;
  }
}

/**
 * Checks whether the request originated from a trusted website host or same-origin CRM browser view.
 */
function isTrustedSameOriginCrmRequest(request: Request): boolean {
  if (hasValidAdminSessionCookie(request)) {
    return true;
  }

  // Public GET queries for widget session sync & delay/persona config are always permitted
  if (request.method === 'GET') {
    return true;
  }

  const originHeader = (request.headers.get('origin') || '').toLowerCase();
  const refererHeader = (request.headers.get('referer') || '').toLowerCase();

  if (
    isBrandHost(originHeader) ||
    isBrandHost(refererHeader) ||
    originHeader.includes('localhost') ||
    refererHeader.includes('localhost') ||
    refererHeader.includes('/embed/chat') ||
    refererHeader.includes('/chat-to-call') ||
    refererHeader.includes('/new-live-chat')
  ) {
    return true;
  }

  const secFetchSite = (request.headers.get('sec-fetch-site') || '').toLowerCase();
  if (secFetchSite === 'same-origin' || secFetchSite === 'same-site') {
    return true;
  }

  try {
    const requestUrl = new URL(request.url);
    const requestHost = (
      request.headers.get('x-forwarded-host') ||
      request.headers.get('host') ||
      requestUrl.host
    )
      .split(',')[0]
      .trim()
      .toLowerCase();

    if (originHeader) {
      const originHost = new URL(originHeader).host.toLowerCase();
      if (originHost === requestHost) return true;
    }

    if (refererHeader) {
      const refererHost = new URL(refererHeader).host.toLowerCase();
      if (refererHost === requestHost) return true;
    }
  } catch {
    return false;
  }

  return false;
}

/**
 * Validates x-api-key or Authorization: Bearer <LIVE_CHAT_API_KEY> when LIVE_CHAT_API_KEY is configured,
 * while permitting authenticated or browser-verified same-origin/trusted-embed requests.
 */
export function verifyLiveChatRequestAuth(request: Request): {
  authorized: boolean;
  authMode?: 'api_key' | 'same_origin' | 'open';
  error?: string;
} {
  const configuredKey = (process.env.LIVE_CHAT_API_KEY || '').trim();
  if (!configuredKey) {
    return { authorized: true, authMode: 'open' };
  }

  const xApiKey = (request.headers.get('x-api-key') || '').trim();
  const authHeader = (request.headers.get('authorization') || '').trim();
  const bearerMatch = authHeader.match(/^Bearer\s+(.+)$/i);
  const bearerToken = bearerMatch ? bearerMatch[1].trim() : '';

  const providedKey = xApiKey || bearerToken;

  if (providedKey) {
    if (safeEqualString(providedKey, configuredKey)) {
      return { authorized: true, authMode: 'api_key' };
    }
    return {
      authorized: false,
      error: 'Unauthorized: Invalid API key provided in x-api-key or Authorization Bearer header.',
    };
  }

  if (isTrustedSameOriginCrmRequest(request)) {
    return { authorized: true, authMode: 'same_origin' };
  }

  return {
    authorized: false,
    error: 'Unauthorized: Valid x-api-key or Authorization: Bearer <LIVE_CHAT_API_KEY> header is required.',
  };
}

