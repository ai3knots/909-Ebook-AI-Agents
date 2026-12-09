import { NextResponse } from 'next/server';
import { executeChatToCallAgent } from '@/chat_to_call';
import connectDB from '@/lib/mongodb';
import ChatLogModel from '@/models/ChatLog';
import LeadModel from '@/models/Lead'; // Registers Lead schema for .populate('leadId')
import CallLogModel from '@/models/CallLog';
import { getActiveChatToCallCredentials } from '@/actions/chatToCallConfig.actions';
import { getLiveChatDelayConfig } from '@/actions/chatConfig.actions';
import { LIVE_CHAT_ADVISOR } from '@/lib/liveChatAdvisorConfig';

export const dynamic = 'force-dynamic';

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, x-session-id',
};

// ============================================================================
// CORS & RESPONSE HELPERS
// ============================================================================

export async function OPTIONS() {
  return new NextResponse(null, {
    status: 200,
    headers: CORS_HEADERS,
  });
}

function jsonSuccess(data: any, status = 200) {
  return NextResponse.json(data, { status, headers: CORS_HEADERS });
}

function jsonError(error: string, status = 400) {
  return NextResponse.json({ success: false, error }, { status, headers: CORS_HEADERS });
}

// ============================================================================
// GET ROUTE HELPER FUNCTIONS
// ============================================================================

/**
 * Extracts author's display name from the lead record.
 */
function getAuthorDisplayName(lead: any): string {
  if (!lead) return 'Author';
  const fullName = `${lead.firstName || ''} ${lead.lastName || ''}`.trim();
  return fullName || 'Author';
}

/**
 * Formats chat message records into UI-friendly message objects.
 */
function formatSessionMessages(rawMessages: any[], authorName: string) {
  return rawMessages.map((m: any, idx: number) => ({
    id: `msg_${m.timestamp ? new Date(m.timestamp).getTime() : Date.now()}_${idx}`,
    role: m.role,
    text: m.content,
    sender: m.role === 'user' ? authorName : LIVE_CHAT_ADVISOR.name,
    timestamp: m.timestamp
      ? new Date(m.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
      : '',
  }));
}

/**
 * Builds a plain-text multi-line transcript from chat messages.
 */
function buildFullTranscript(rawMessages: any[], authorName: string): string {
  return rawMessages
    .map((m: any) => `${m.role === 'user' ? authorName : LIVE_CHAT_ADVISOR.name}: ${m.content}`)
    .join('\n\n');
}

/**
 * Retrieves the most recent call log associated with the lead.
 */
async function fetchRecentCallLog(lead: any) {
  if (!lead?._id && !lead?.phoneNumber) return null;

  return CallLogModel.findOne({
    $or: [
      { leadId: lead?._id },
      { confirmedPhone: lead?.phoneNumber },
    ],
  }).sort({ createdAt: -1 }).lean();
}

/**
 * Assembles the full session inspection payload for GET requests.
 */
function buildSessionDetailsPayload(
  sessionId: string,
  chat: any,
  lead: any,
  recentCall: any,
  activeCreds: any
) {
  const rawMessages = chat.messages || [];
  const authorName = getAuthorDisplayName(lead);
  const formattedMessages = formatSessionMessages(rawMessages, authorName);
  const fullChatTranscript = buildFullTranscript(rawMessages, authorName);

  return {
    success: true,
    exists: true,
    sessionId,
    conversationStage: chat.conversationStage || 'INITIAL_ENGAGEMENT',
    chatOutcome: chat.chatOutcome || 'ongoing',
    callTriggered: chat.chatOutcome === 'Call Triggered',
    activeAgentId: activeCreds.agentId,
    activeAgentName: activeCreds.agentName,
    activePhoneNumberId: activeCreds.agentPhoneNumberId,
    activePhoneNumber: activeCreds.phoneNumber,
    lead: lead
      ? {
          name: authorName,
          phone: lead.phoneNumber,
          email: lead.email,
          bookTopic: lead.bookTopic,
          writingStage: lead.writingStage,
        }
      : null,
    callStatus: recentCall ? recentCall.callStatus : null,
    fullChatTranscript,
    messages: formattedMessages,
  };
}

// ============================================================================
// POST ROUTE HELPER FUNCTIONS
// ============================================================================

/**
 * Resolves user message content from plain text or attachments fallback.
 */
function resolveUserMessageContent(message?: string, attachments?: any[]): string {
  return (message || (attachments?.length ? '[Sent an image]' : '')).trim();
}

/**
 * Upserts visitor data and browser metadata into ChatLog if supplied.
 */
async function syncVisitorAndMetadata(sessionId: string, visitor?: any, metadata?: any) {
  if (!visitor && !metadata) return;

  await ChatLogModel.findOneAndUpdate(
    { senderPsid: sessionId },
    {
      $setOnInsert: {
        senderPsid: sessionId,
        platform: 'web',
        chatType: 'Live',
        chatStatus: 'ongoing',
      },
      $set: {
        'rawWebhookPayload.visitor': visitor || {},
        'rawWebhookPayload.metadata': metadata || {},
      },
    },
    { upsert: true, new: true }
  );
}

/**
 * Checks if the chat outcome was transitioned to "Call Triggered" during agent execution.
 */
async function checkCallOutcomeTriggered(sessionId: string): Promise<boolean> {
  const chatLog = await ChatLogModel.findOne({ senderPsid: sessionId }).lean();
  return chatLog?.chatOutcome === 'Call Triggered';
}

// ============================================================================
// MAIN ROUTE HANDLERS
// ============================================================================

/**
 * GET /api/chat-to-call?sessionId=...&channel=live|smm
 * Inspects conversation history and call status for a Chat-to-Call session.
 */
export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const sessionId = searchParams.get('sessionId');
    const channel = (searchParams.get('channel') || 'live') as 'smm' | 'live';

    if (!sessionId) {
      return jsonError('sessionId query parameter is required', 400);
    }

    await connectDB();

    const chat = await ChatLogModel.findOne({ senderPsid: sessionId }).populate('leadId').lean();
    if (!chat) {
      return jsonSuccess({ success: true, exists: false, sessionId, channel, messages: [] });
    }

    const lead = chat.leadId as any;
    const [recentCall, activeCreds, delayConfig] = await Promise.all([
      fetchRecentCallLog(lead),
      getActiveChatToCallCredentials(channel),
      getLiveChatDelayConfig(channel),
    ]);

    const payload = {
      ...buildSessionDetailsPayload(sessionId, chat, lead, recentCall, activeCreds),
      channel,
      delayConfig,
    };
    return jsonSuccess(payload);
  } catch (error: any) {
    console.error('Error fetching chat-to-call session:', error);
    return jsonError(error.message, 500);
  }
}

/**
 * POST /api/chat-to-call
 * Ingests author chat message, executes the channel-specific Chat-to-Call agent (Live vs SMM),
 * and autonomously triggers ElevenLabs outbound dial with channel-specific rates when phone/intent is detected.
 */
export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { sessionId, message, visitor, metadata, attachments, imageUrl, channel = 'live' } = body;

    const resolvedMessage = resolveUserMessageContent(message, attachments);

    if (!sessionId || !resolvedMessage) {
      return jsonError('sessionId and message are required', 400);
    }

    await connectDB();

    const isLive = channel === 'live';

    // Attach visitor and metadata if provided
    await syncVisitorAndMetadata(sessionId, visitor, metadata);

    // Execute the segregated Chat-to-Call agent with channel pricing & persona
    const result = await executeChatToCallAgent({
      sessionId,
      userMessage: resolvedMessage,
      attachments,
      imageUrl,
      platform: isLive ? 'web' : 'messenger',
      chatType: isLive ? 'Live' : 'SMM',
      channel: isLive ? 'live' : 'smm',
    });

    // Check if an outbound call was initiated during this turn
    const callTriggered = await checkCallOutcomeTriggered(sessionId);

    // Check if a lead has been captured/linked
    const chatLog = await ChatLogModel.findOne({ senderPsid: sessionId }).select('leadId').lean();

    // Fetch channel delay config to inform client
    const delayConfig = await getLiveChatDelayConfig(isLive ? 'live' : 'smm');

    return jsonSuccess({
      success: true,
      channel,
      reply: result.reply,
      replies: result.replies || [result.reply],
      stage: result.stage,
      leadCaptured: Boolean(chatLog?.leadId),
      callTriggered,
      chatLogId: result.chatLogId,
      delayConfig,
    });
  } catch (error: any) {
    console.error('❌ [POST /api/chat-to-call] Error:', error);
    return jsonError(error.message || 'Internal error', 500);
  }
}
