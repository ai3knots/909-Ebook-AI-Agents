import { NextResponse } from 'next/server';
import { getNewLiveChatRuntimeConfig } from '@/actions/newLiveChatHub.actions';
import { normalizeLiveChatSequenceConfig } from '@/lib/liveChatSequenceConfig';
import { LIVE_CHAT_ADVISOR } from '@/lib/liveChatAdvisorConfig';
import { getBrand } from '@/lib/brands';
import { brandAdvisorName } from '@/lib/brands/advisor';

export const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, x-session-id, x-visitor-id, x-api-key',
};

declare global {
  // eslint-disable-next-line no-var
  var __fastRuntimeConfigCache: { data: any; expiresAt: number } | null | undefined;
}

/**
 * Returns runtime config cached for 30 seconds for high-frequency visitor pings.
 */
export async function getFastRuntimeConfig() {
  const cached = globalThis.__fastRuntimeConfigCache;
  if (cached && Date.now() < cached.expiresAt) {
    return cached.data;
  }
  const data = await getNewLiveChatRuntimeConfig();
  globalThis.__fastRuntimeConfigCache = { data, expiresAt: Date.now() + 30000 };
  return data;
}

/**
 * Builds origin-aware CORS headers when an Origin header is present.
 */
export function getCorsHeaders(request?: Request): Record<string, string> {
  const origin = request?.headers?.get('origin');
  if (!origin) return CORS_HEADERS;
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Credentials': 'true',
    'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, x-session-id, x-visitor-id, x-api-key',
    Vary: 'Origin',
  };
}

/**
 * Wraps JSON success responses with consistent CORS headers.
 */
export function jsonSuccess(data: any, status = 200, request?: Request) {
  return NextResponse.json(data, { status, headers: getCorsHeaders(request) });
}

/**
 * Wraps JSON error responses with consistent CORS headers.
 */
export function jsonError(error: string, status = 400, request?: Request) {
  return NextResponse.json({ success: false, error }, { status, headers: getCorsHeaders(request) });
}

/**
 * Extracts normalized typing/bubble delay settings from runtime configuration.
 */
export function buildDelayConfig(runtimeConfig: any) {
  const sequenceConfig = normalizeLiveChatSequenceConfig(
    runtimeConfig?.sequenceConfig,
    runtimeConfig?.delaySeconds
  );
  return {
    delayEnabled: runtimeConfig.delayEnabled,
    delaySeconds: sequenceConfig.interactedDelaySeconds,
    typingSpeedCps: runtimeConfig.typingSpeedCps,
    bubbleDelaySeconds: runtimeConfig.bubbleDelaySeconds,
    preTypingDelaySeconds: runtimeConfig.preTypingDelaySeconds ?? 1.5,
    inactivitySeconds: sequenceConfig.postInteractionInactivitySeconds,
    sequenceConfig,
  };
}

/**
 * Resolves the advisor display name and persona ID, favoring explicit overrides over runtime defaults.
 */
export function resolveAdvisorIdentity(
  runtimeConfig: any,
  overrideName?: string,
  _overridePersona?: string,
  /** Chat's brand: a brand with its own advisor (Studio: Michael) always shows that advisor. */
  brand?: unknown
): { advisorName: string; advisorPersona: string } {
  const advisorName = brandAdvisorName(getBrand(brand), overrideName || runtimeConfig?.advisorName);
  const advisorPersona = LIVE_CHAT_ADVISOR.persona;
  return { advisorName, advisorPersona };
}

