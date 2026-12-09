import { NextRequest, NextResponse } from 'next/server';

export interface CorsOptions {
  methods?: string;
  headers?: string;
  origin?: string;
  credentials?: boolean;
}

/**
 * Returns standard static CORS headers (for public webhooks / tools / media routes).
 */
export function createCorsHeaders(options: CorsOptions = {}): Record<string, string> {
  const {
    methods = 'GET, POST, OPTIONS',
    headers = 'Content-Type, Authorization',
    origin = '*',
    credentials = false,
  } = options;

  const result: Record<string, string> = {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': methods,
    'Access-Control-Allow-Headers': headers,
  };

  if (credentials && origin !== '*') {
    result['Access-Control-Allow-Credentials'] = 'true';
    result.Vary = 'Origin';
  }

  return result;
}

/**
 * Reflects the caller's Origin header when present (supporting credentials) or falls back to '*'.
 * Used by upload & widget endpoints accessed from embedded sites and the CRM dashboard.
 */
export function createDynamicOriginCorsHeaders(
  req?: Request | NextRequest,
  options: Omit<CorsOptions, 'origin' | 'credentials'> = {}
): Record<string, string> {
  const methods = options.methods || 'POST, OPTIONS';
  const headers = options.headers || 'Content-Type';
  const origin = req?.headers?.get('origin');

  if (!origin) {
    return createCorsHeaders({ methods, headers, origin: '*' });
  }

  return createCorsHeaders({
    methods,
    headers,
    origin,
    credentials: true,
  });
}

/**
 * Convenience preflight OPTIONS response builder.
 */
export function corsOptionsResponse(
  headers: Record<string, string>,
  status: number = 204
): NextResponse {
  return new NextResponse(null, { status, headers });
}
