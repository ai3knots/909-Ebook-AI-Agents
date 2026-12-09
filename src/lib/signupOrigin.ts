/**
 * Strict Origin & CORS validation for the Public Sign Up Lead API (/api/leads/signup).
 * Restricts cross-origin browser submissions to registered brand domains (src/lib/brands)
 * and authorized application hosts.
 */
import { extractHostname, getAllBrandDomains, isBrandHost } from '@/lib/brands';

export const AUTHORIZED_SIGNUP_DOMAINS = getAllBrandDomains();

export function isAllowedSignupHostname(hostname: string | null, requestHost?: string): boolean {
  if (!hostname) return false;
  const lower = hostname.toLowerCase();

  // Registered brand domains + subdomains (includes the deployment host)
  if (isBrandHost(lower)) return true;

  // Same-origin CRM host match
  if (requestHost) {
    const reqHostname = extractHostname(requestHost);
    if (reqHostname && lower === reqHostname) {
      return true;
    }
  }

  // Localhost for development / local testing
  const reqIsLocal =
    Boolean(requestHost) &&
    (requestHost!.includes('localhost') || requestHost!.includes('127.0.0.1'));
  if (
    (process.env.NODE_ENV !== 'production' || reqIsLocal) &&
    (lower === 'localhost' || lower === '127.0.0.1')
  ) {
    return true;
  }

  // Optional comma-separated custom domains from environment
  const extraRaw = process.env.ALLOWED_SIGNUP_ORIGINS || '';
  if (extraRaw.trim()) {
    const extras = extraRaw
      .split(',')
      .map((s) => extractHostname(s))
      .filter(Boolean) as string[];
    if (extras.some((ext) => lower === ext || lower.endsWith(`.${ext}`))) {
      return true;
    }
  }

  return false;
}

export function validateSignupRequestOrigin(headers: Headers): {
  allowed: boolean;
  originHeader: string | null;
  matchedOrigin: string | null;
  reason?: string;
} {
  const originHeader = headers.get('origin')?.trim() || null;
  const refererHeader = headers.get('referer')?.trim() || null;
  const requestHost = headers.get('x-forwarded-host') || headers.get('host') || undefined;

  if (originHeader) {
    const originHost = extractHostname(originHeader);
    if (isAllowedSignupHostname(originHost, requestHost)) {
      return {
        allowed: true,
        originHeader,
        matchedOrigin: originHeader,
      };
    }
    return {
      allowed: false,
      originHeader,
      matchedOrigin: null,
      reason: `Origin "${originHeader}" is not authorized to submit leads.`,
    };
  }

  if (refererHeader) {
    const refererHost = extractHostname(refererHeader);
    if (isAllowedSignupHostname(refererHost, requestHost)) {
      return {
        allowed: true,
        originHeader: null,
        matchedOrigin: new URL(refererHeader).origin,
      };
    }
    return {
      allowed: false,
      originHeader: null,
      matchedOrigin: null,
      reason: `Referer "${refererHeader}" is not authorized to submit leads.`,
    };
  }

  // No Origin and no Referer (server-to-server webhook / cURL)
  return {
    allowed: true,
    originHeader: null,
    matchedOrigin: null,
  };
}

export function buildSignupCorsHeaders(headers: Headers): Record<string, string> {
  const check = validateSignupRequestOrigin(headers);
  const base: Record<string, string> = {
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-API-Key',
    Vary: 'Origin',
  };

  if (check.allowed && check.matchedOrigin) {
    return {
      ...base,
      'Access-Control-Allow-Origin': check.matchedOrigin,
      'Access-Control-Allow-Credentials': 'true',
    };
  }

  // Do not echo unauthorized origins or '*'
  return base;
}

