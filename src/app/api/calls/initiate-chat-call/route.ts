import crypto from 'crypto';
import { NextResponse } from 'next/server';
import { initiateChatToCall } from '@/lib/chatToCall';
import { completePendingFollowUpOnManualCall } from '@/lib/followUpHistory';
import { getSessionUser } from '@/lib/auth';
import { requireDebugRoute } from '@/lib/routeGuards';
import { corsOptionsResponse, createCorsHeaders } from '@/lib/api/cors';
import { getErrorMessage } from '@/lib/shared';

export const dynamic = 'force-dynamic';

const CORS_HEADERS = createCorsHeaders({
  methods: 'POST, OPTIONS',
  headers: 'Content-Type, Authorization, x-session-id, x-api-key',
});

function hasValidInternalApiKey(request: Request): boolean {
  const configuredKeys = [
    process.env.LIVE_CHAT_API_KEY,
    process.env.CHAT_WIDGET_API_KEY,
    process.env.INTERNAL_API_SECRET,
  ].filter((k): k is string => Boolean(k && k.trim()));

  if (configuredKeys.length === 0) return false;

  const authHeader = request.headers.get('authorization') || '';
  const bearerToken = authHeader.toLowerCase().startsWith('bearer ')
    ? authHeader.slice(7).trim()
    : '';
  const provided = (request.headers.get('x-api-key') || bearerToken || '').trim();
  if (!provided) return false;

  const providedBuf = Buffer.from(provided, 'utf8');
  return configuredKeys.some((expected) => {
    const expectedBuf = Buffer.from(expected.trim(), 'utf8');
    return (
      providedBuf.length === expectedBuf.length &&
      crypto.timingSafeEqual(providedBuf, expectedBuf)
    );
  });
}

export async function OPTIONS() {
  return corsOptionsResponse(CORS_HEADERS, 200);
}

export async function GET() {
  const blocked = requireDebugRoute();
  if (blocked) return blocked;

  const admin = await getSessionUser();
  if (!admin) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401, headers: CORS_HEADERS });
  }

  const { getPhoneNumbers } = await import('@/lib/elevenlabs');
  const numbers = await getPhoneNumbers();
  return NextResponse.json(
    {
      status: 'active',
      configuredPhoneIdInEnv: process.env.AGENT_PHONE_NUMBER_ID,
      availablePhoneNumbersInElevenLabs: numbers,
    },
    { headers: CORS_HEADERS }
  );
}

/**
 * POST /api/calls/initiate-chat-call
 * Triggers an autonomous outbound voice call to the author with full chat context.
 * Requires either a logged-in CRM admin session or a configured internal API key.
 */
export async function POST(request: Request) {
  try {
    const admin = await getSessionUser();
    if (!admin && !hasValidInternalApiKey(request)) {
      return NextResponse.json(
        { success: false, error: 'Unauthorized' },
        { status: 401, headers: CORS_HEADERS }
      );
    }

    const body = await request.json();
    const {
      leadId,
      sessionId,
      phoneNumber,
      fullName,
      email,
      bookTopic,
      writingStage,
      callReason,
      agentId,
      agentPhoneNumberId,
      channel,
      triggerSource = channel === 'live' ? 'chat_to_call_live_web' : 'chat_agent',
    } = body;

    if (!sessionId && !phoneNumber) {
      return NextResponse.json(
        { error: 'Either sessionId or phoneNumber is required to initiate call' },
        { status: 400, headers: CORS_HEADERS }
      );
    }

    const currentSessionId = sessionId || `manual_call_${Date.now()}`;

    const result = await initiateChatToCall({
      leadId,
      sessionId: currentSessionId,
      phoneNumber,
      fullName,
      email,
      bookTopic,
      writingStage,
      callReason,
      agentId,
      agentPhoneNumberId,
      channel,
      triggerSource,
    });

    if (!result.success) {
      return NextResponse.json(
        { success: false, error: result.error },
        { status: 400, headers: CORS_HEADERS }
      );
    }

    if (result.leadId && triggerSource?.includes('manual')) {
      await completePendingFollowUpOnManualCall({
        leadId: result.leadId,
        conversationId: result.conversationId,
        callLogId: result.callLogId,
        triggerSource,
      }).catch(() => null);
    }

    return NextResponse.json(
      {
        success: true,
        conversationId: result.conversationId,
        callLogId: result.callLogId,
        leadId: result.leadId,
        dialedPhone: result.dialedPhone,
        dynamicVariables: result.dynamicVariables,
        message: result.message,
      },
      { headers: CORS_HEADERS }
    );
  } catch (error: unknown) {
    console.error('Error in /api/calls/initiate-chat-call:', error);
    return NextResponse.json(
      { error: getErrorMessage(error, 'Failed to initiate chat-to-call') },
      { status: 500, headers: CORS_HEADERS }
    );
  }
}
