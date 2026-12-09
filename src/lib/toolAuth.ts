import { NextResponse } from 'next/server';

/**
 * Voice-agent tool endpoints are called by ElevenLabs with the shared `X-Tool-Secret` header.
 * Fails closed: when TOOL_SHARED_SECRET is not configured, nothing is authorized.
 */
export function isToolRequestAuthorized(request: Request): boolean {
  const secret = process.env.TOOL_SHARED_SECRET;
  return Boolean(secret) && request.headers.get('x-tool-secret') === secret;
}

export function toolUnauthorizedResponse(headers?: HeadersInit): NextResponse {
  return NextResponse.json({ ok: false, success: false, error: 'Unauthorized.' }, { status: 401, headers });
}
