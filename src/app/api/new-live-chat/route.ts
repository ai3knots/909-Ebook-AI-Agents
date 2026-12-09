import { NextResponse } from 'next/server';
import { verifyLiveChatRequestAuth } from './helpers/auth';
import { handleDeleteChatHistory, handleGetChatHistory } from './helpers/chatHistory';
import { handleChatTurn } from './helpers/chatTurn';
import {
  dispatchLiveChatEvent,
  isPublicLiveChatEventType,
  type LiveChatGeoContext,
} from './helpers/eventHandlers';
import { getCorsHeaders, jsonError } from './helpers/http';
import { resolveRequestGeoPayload, sanitizeVisitorPageUrl } from './helpers/visitorMetadata';
import { resolveRequestBrand } from '@/services/brand/resolveRequestBrand';

export const dynamic = 'force-dynamic';

/**
 * Handles CORS preflight requests for /api/new-live-chat.
 */
export async function OPTIONS(request: Request) {
  return new NextResponse(null, {
    status: 200,
    headers: getCorsHeaders(request),
  });
}

/**
 * GET /api/new-live-chat
 * Retrieves chat history, visitor state, and runtime config for a session.
 */
export async function GET(request: Request) {
  return handleGetChatHistory(request);
}

/**
 * DELETE /api/new-live-chat
 * Clears testing-mode chat history for a session from MongoDB.
 */
export async function DELETE(request: Request) {
  return handleDeleteChatHistory(request);
}

/**
 * POST /api/new-live-chat
 * Dispatches widget telemetry/state pings or invokes the empirical new_livechat LangGraph agent.
 */
export async function POST(request: Request) {
  try {
    const turnStartedAt = Date.now();
    const rawBody = await request.text();
    let body: Record<string, any> = {};
    if (rawBody && rawBody.trim()) {
      try {
        body = JSON.parse(rawBody);
      } catch {
        return jsonError('Invalid JSON request payload', 400, request);
      }
    }

    const {
      messages: incomingBurstMessages = [],
      sessionId,
      visitorId,
      userId,
      imageUrl,
      visitor = {},
      metadata = {},
      skipServerDelay = false,
      type,
    } = body;

    let authResult: ReturnType<typeof verifyLiveChatRequestAuth> | null = null;
    if (!isPublicLiveChatEventType(type)) {
      authResult = verifyLiveChatRequestAuth(request);
      if (!authResult.authorized) {
        return jsonError(authResult.error || 'Unauthorized', 401);
      }
    }

    const currentSessionId =
      sessionId ||
      visitorId ||
      userId ||
      request.headers.get('x-session-id') ||
      request.headers.get('x-visitor-id') ||
      `new_live_user_${Date.now()}`;

    const requestReferer = request.headers.get('referer') || '';
    const resolvedPageUrl = sanitizeVisitorPageUrl(
      visitor?.pageUrl || metadata?.pageUrl || body?.pageUrl || requestReferer || ''
    );
    const resolvedPageTitle = visitor?.pageTitle || metadata?.pageTitle || body?.pageTitle || '';
    const resolvedReferrer = sanitizeVisitorPageUrl(
      visitor?.referrer || metadata?.referrer || body?.referrer || requestReferer || ''
    );
    const requestUserAgent = request.headers.get('user-agent') || visitor?.userAgent || '';
    const brand = resolveRequestBrand({
      request,
      pageUrl: resolvedPageUrl,
      hint: body?.brand ?? metadata?.brand ?? visitor?.brand,
    });
    const timeZoneHint = visitor?.timeZone || body?.timeZone;

    let cachedGeoContext: Promise<LiveChatGeoContext> | null = null;
    const getGeoContext = () => {
      if (!cachedGeoContext) {
        cachedGeoContext = resolveRequestGeoPayload({
          request,
          pageUrl: resolvedPageUrl,
          pageTitle: resolvedPageTitle,
          referrer: resolvedReferrer,
          timeZoneHint,
        }).then(({ clientIp, geo, geoPayload }) => ({
          clientIp,
          geo,
          geoPayload,
          resolvedPageTitle,
          resolvedReferrer,
          requestUserAgent,
        }));
      }
      return cachedGeoContext;
    };

    const eventResponse = await dispatchLiveChatEvent({
      request,
      body,
      currentSessionId,
      resolvedPageUrl,
      brand,
      visitor,
      metadata,
      getGeoContext,
    });
    if (eventResponse) {
      return eventResponse;
    }

    const { clientIp, geo, geoPayload } = await getGeoContext();
    // Awaited so an error inside the turn reaches the catch below (logged, JSON body) instead of an empty 500.
    return await handleChatTurn({
      body,
      currentSessionId,
      incomingBurstMessages,
      imageUrl,
      visitor,
      metadata,
      skipServerDelay,
      resolvedPageUrl,
      resolvedPageTitle,
      resolvedReferrer,
      requestUserAgent,
      clientIp,
      geo,
      geoPayload,
      authMode: authResult?.authMode,
      turnStartedAt,
      brand,
    });
  } catch (error: any) {
    console.error('Error in /api/new-live-chat route:', error);
    return jsonError(error.message || 'Failed to process new live chat turn', 500);
  }
}
