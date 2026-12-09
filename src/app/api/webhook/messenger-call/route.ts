import { NextResponse } from 'next/server';
import { executeChatToCallAgent } from '@/chat_to_call';
import { appendChatMessage } from '@/lib/chatLog';
import connectDB from '@/lib/mongodb';
import ChatLogModel from '@/models/ChatLog';
import { enqueueMessengerTurn, cancelPendingMessengerTurn } from '@/lib/messengerDebounce';
import { recordReadReceipt } from '@/lib/followUp/receipts';
import { recordMetaWebhookReaction } from '@/lib/chatReactions';
import { isRecentBotMid, isRecentCrmAdminMid } from '@/lib/meta';
import { handleMetaWebhookVerify, verifyMetaWebhookSignature } from '@/lib/metaWebhook';
import { resumeAgentAfterOptOut } from '@/services/chat/optOutResume.service';

export const dynamic = 'force-dynamic';
export const maxDuration = 120;

/**
 * GET /api/webhook/messenger-call
 * Meta Webhook verification handshake or health check.
 */
export async function GET(request: Request) {
  const verification = handleMetaWebhookVerify(request, 'Messenger-Call Webhook');
  if (verification) return verification;

  // Friendly status endpoint if accessed via browser / monitoring
  return NextResponse.json({
    status: 'active',
    endpoint: '/api/webhook/messenger-call',
    engine: 'Chat-to-Call (ElevenLabs Autonomous + Lead Capture)',
    timestamp: new Date().toISOString(),
  });
}

/**
 * POST /api/webhook/messenger-call
 * Ingests Facebook Messenger events and routes them through the Chat-to-Call engine
 * with real-time mark_seen, typing_on, autonomous outbound call dispatch,
 * and seamless Human Auto-Takeover & Sync for Meta Page Inbox messages.
 */
export async function POST(request: Request) {
  try {
    const rawBody = await request.text();
    const signature = request.headers.get('x-hub-signature-256');
    if (!verifyMetaWebhookSignature(rawBody, signature)) {
      console.warn('❌ [Messenger-Call Webhook] Invalid X-Hub-Signature-256 header.');
      return new NextResponse('Invalid Signature', { status: 401 });
    }
    const body = JSON.parse(rawBody || '{}');

    // -------------------------------------------------------------
    // Direct REST Testing Support (e.g. curl / Postman without Meta)
    // -------------------------------------------------------------
    if (body.test === true || (!body.object && body.senderPsid && body.message)) {
      const testPsid = body.senderPsid || `test_messenger_${Date.now()}`;
      const testMsg = body.message.trim();

      console.log(`🧪 [Messenger-Call Webhook] Direct REST test received for ${testPsid}: "${testMsg}"`);

      const result = await executeChatToCallAgent({
        sessionId: testPsid,
        userMessage: testMsg,
        platform: 'messenger',
        chatType: 'SMM',
      });

      return NextResponse.json({
        success: true,
        source: 'direct_test',
        sessionId: testPsid,
        reply: result.reply,
        stage: result.stage,
      });
    }

    // -------------------------------------------------------------
    // Standard Meta Webhook Event Processing
    // -------------------------------------------------------------
    if (body.object === 'page') {
      for (const entry of body.entry || []) {
        for (const webhookEvent of entry.messaging || []) {
          if (!webhookEvent) continue;

          // "Seen" receipts: remember when the author opened our messages (used by follow-ups), then move on.
          if (webhookEvent.read) {
            await recordReadReceipt(webhookEvent, 'messenger');
            continue;
          }

          // "Reaction" events: customer or admin reacted with an emoji (love, like, haha, etc.)
          if (webhookEvent.reaction) {
            await recordMetaWebhookReaction(webhookEvent, 'messenger');
            continue;
          }

          // -------------------------------------------------------------
          // Echo Message Handling: Differentiate Bot vs Human Takeover
          // -------------------------------------------------------------
          if (webhookEvent.message?.is_echo) {
            const mid = webhookEvent.message?.mid;
            const metadata = webhookEvent.message?.metadata;

            // 1. Skip automated messages sent by Emma AI
            if (metadata === 'EMMA_AI_AGENT' || isRecentBotMid(mid)) {
              continue;
            }

            // 2. Skip manual messages already persisted via CRM dashboard
            if (metadata === 'CRM_ADMIN' || isRecentCrmAdminMid(mid)) {
              continue;
            }

            // 3. HUMAN CONSULTANT DIRECT MESSENGER TAKEOVER
            // A human consultant replied directly from Facebook Page Inbox, Meta Business Suite, or Messenger app.
            const pageId = entry.id;
            const authorPsid = webhookEvent.recipient?.id === pageId
              ? webhookEvent.sender?.id
              : (webhookEvent.recipient?.id || webhookEvent.sender?.id);

            if (!authorPsid) {
              console.warn('⚠️ [Messenger-Call Webhook] Echo received without valid authorPsid:', webhookEvent);
              continue;
            }

            // Parse attachments sent by consultant
            const rawAttachments = webhookEvent.message?.attachments || [];
            const attachments = rawAttachments
              .filter((att: any) => att?.payload?.url)
              .map((att: any) => {
                const rawType = (att.type || '').toLowerCase();
                const url = att.payload.url || '';
                const isAudio = rawType === 'audio' || Boolean(url.match(/\.(mp3|wav|ogg|m4a|aac|webm|opus)/i));
                const isVideo = rawType === 'video' || Boolean(url.match(/\.(mp4|mov|webm)/i));
                const isImg = rawType === 'image' || Boolean(url.match(/\.(jpeg|jpg|png|gif|webp)/i));
                return {
                  type: (isAudio ? 'audio' : isVideo ? 'video' : isImg ? 'image' : 'file') as 'image' | 'video' | 'audio' | 'file',
                  url,
                };
              });

            let humanText = (webhookEvent.message?.text || '').trim();
            if (!humanText && attachments.length > 0) {
              const firstType = attachments[0]?.type;
              if (firstType === 'audio') humanText = '[Audio message sent by consultant]';
              else if (firstType === 'video') humanText = '[Video sent by consultant]';
              else if (firstType === 'image') humanText = '[Image sent by consultant]';
              else humanText = '[Document sent by consultant]';
            }

            console.log(`👤 [Messenger Human Takeover] Consultant messaged ${authorPsid} from Page Inbox: "${humanText}". Taking over conversation...`);

            // A. Immediately cancel any scheduled Emma debounce turn & turn off typing dots
            cancelPendingMessengerTurn(authorPsid);

            // B. Append consultant message to MongoDB as 'admin'
            await appendChatMessage({
              senderPsid: authorPsid,
              platform: 'messenger',
              chatType: 'SMM',
              role: 'admin',
              content: humanText || '[Message sent by consultant]',
              attachments,
            });

            // C. Auto-set agentEnabled = false and chatOutcome = 'Human Takeover'
            await connectDB();
            await ChatLogModel.findOneAndUpdate(
              { senderPsid: authorPsid, platform: 'messenger' },
              {
                $set: {
                  agentEnabled: false,
                  chatOutcome: 'Human Takeover',
                },
              },
              { sort: { updatedAt: -1 } }
            );

            console.log(`✅ [Messenger Human Takeover] Emma auto-disabled and human message synced for ${authorPsid}.`);
            continue;
          }

          const senderPsid = webhookEvent.sender?.id;
          const incomingMid = webhookEvent.message?.mid;

          const stickerId =
            webhookEvent.message?.sticker_id ||
            webhookEvent.message?.attachments?.[0]?.payload?.sticker_id;
          const isSticker = Boolean(stickerId);

          const isThumbsUpSticker =
            stickerId === 369239263222822 ||
            stickerId === '369239263222822' ||
            stickerId === 369239383222810 ||
            stickerId === '369239383222810' ||
            stickerId === 369239343222814 ||
            stickerId === '369239343222814';

          const rawAttachments = webhookEvent.message?.attachments || [];
          const attachments = rawAttachments
            .filter((att: any) => att?.payload?.url)
            .map((att: any) => {
              const rawType = (att.type || '').toLowerCase();
              const url = att.payload.url || '';
              const isAudio = rawType === 'audio' || Boolean(url.match(/\.(mp3|wav|ogg|m4a|aac|webm|opus)/i));
              const isVideo = rawType === 'video' || Boolean(url.match(/\.(mp4|mov|webm)/i));
              const isImg = rawType === 'image' || Boolean(att.payload?.sticker_id) || Boolean(url.match(/\.(jpeg|jpg|png|gif|webp)/i));
              return {
                type: (isAudio ? 'audio' : isVideo ? 'video' : isImg ? 'image' : 'file') as 'image' | 'video' | 'audio' | 'file',
                url,
                name: att.payload?.sticker_id || isSticker ? 'Sticker' : undefined,
              };
            });

          const hasAttachments = attachments.length > 0;
          let incomingText = (webhookEvent.message?.text || '').trim();
          if (isSticker && !incomingText) {
            incomingText = isThumbsUpSticker ? '👍' : '[Sticker]';
          } else if (!incomingText && hasAttachments) {
            const firstType = attachments[0]?.type;
            if (firstType === 'audio') incomingText = '[Voice note / Audio]';
            else if (firstType === 'video') incomingText = '[Shared a video]';
            else if (firstType === 'image') incomingText = attachments[0]?.name === 'Sticker' ? '[Sticker]' : '[Shared an image]';
            else incomingText = '[Shared a document]';
          }

          if (senderPsid && (incomingText || hasAttachments)) {
            console.log(
              `💬 [Messenger-Call Webhook] Message from ${senderPsid}: "${incomingText}"${
                hasAttachments ? ` (${attachments.length} attachment(s))` : ''
              }`
            );

            // 1. Immediately persist incoming user turn to MongoDB
            const chatLog = await appendChatMessage({
              senderPsid,
              platform: 'messenger',
              chatType: 'SMM',
              role: 'user',
              content: incomingText,
              attachments,
              mid: incomingMid,
            });

            // 2. A user who said STOP and writes again gets replies again (human takeovers stay off).
            if (chatLog.agentEnabled === false && (await resumeAgentAfterOptOut(chatLog._id, incomingText))) {
              chatLog.agentEnabled = true;
            }

            // If human has taken over (agentEnabled === false), do NOT enqueue Emma!
            if (chatLog.agentEnabled === false) {
              console.log(`👤 [Messenger-Call Webhook] Human Takeover is active for ${senderPsid}; message logged, skipping Emma reply.`);
              continue;
            }

            // 3. Schedule non-blocking debounce in memory:
            // Immediately acknowledges with 'mark_seen', pauses silently without typing dots (~22s),
            // then shows typing dots for ~6-8s before delivering reply. Batches rapid messages together.
            enqueueMessengerTurn({
              senderPsid,
              incomingText,
              attachments,
              engine: 'chat-to-call',
              chatLogId: chatLog._id.toString(),
            });
          }
        }
      }

      // Return 200 OK immediately to satisfy Meta's webhook timeout requirement
      return new NextResponse('EVENT_RECEIVED', { status: 200 });
    }

    return new NextResponse('Not Found', { status: 404 });
  } catch (error: any) {
    console.error('❌ [Messenger-Call Webhook] Fatal error in POST handler:', error);
    return new NextResponse('Internal Server Error', { status: 500 });
  }
}
