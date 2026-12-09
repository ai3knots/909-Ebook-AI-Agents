import { NextResponse } from 'next/server';
import connectDB from '@/lib/mongodb';
import ChatLogModel from '@/models/ChatLog';
import { appendChatMessage } from '@/lib/chatLog';
import { enqueueMessengerTurn, cancelPendingMessengerTurn } from '@/lib/messengerDebounce';
import { findOrCreateSocialLead } from '@/lib/metaProfile';
import { recordReadReceipt } from '@/lib/followUp/receipts';
import { recordMetaWebhookReaction } from '@/lib/chatReactions';
import { isRecentBotMid, isRecentCrmAdminMid } from '@/lib/meta';
import { handleMetaWebhookVerify, verifyMetaWebhookSignature } from '@/lib/metaWebhook';
import { resumeAgentAfterOptOut } from '@/services/chat/optOutResume.service';

export const dynamic = 'force-dynamic';
export const maxDuration = 120;

export async function GET(request: Request) {
  return handleMetaWebhookVerify(request, 'Messenger Webhook') || new NextResponse('Bad Request', { status: 400 });
}

export async function POST(request: Request) {
  try {
    const rawBody = await request.text();
    const signature = request.headers.get('x-hub-signature-256');
    if (!verifyMetaWebhookSignature(rawBody, signature)) {
      console.warn('❌ [Messenger Webhook] Invalid X-Hub-Signature-256 header.');
      return new NextResponse('Invalid Signature', { status: 401 });
    }
    const body = JSON.parse(rawBody || '{}');
    console.log("🔥 INCOMING WEBHOOK PAYLOAD:", JSON.stringify(body, null, 2));

    // Check if this is an event from a page subscription
    if (body.object === 'page') {
      
      // Iterate over each entry - there may be multiple if batched
      for (const entry of body.entry) {
        // Get the webhook event. entry.messaging is an array, but 
        // will only ever contain one event, so we get index 0
        const webhookEvent = entry.messaging?.[0];
        
        if (!webhookEvent) continue;

        // "Seen" receipts: remember when the author opened our messages (used by follow-ups), then move on.
        if (webhookEvent.read) {
          await recordReadReceipt(webhookEvent, 'messenger');
          continue;
        }

        // "Reaction" events: customer or admin reacted with an emoji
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
          const pageId = entry.id;
          const authorPsid = webhookEvent.recipient?.id === pageId
            ? webhookEvent.sender?.id
            : (webhookEvent.recipient?.id || webhookEvent.sender?.id);

          if (!authorPsid) {
            console.warn('⚠️ [Messenger Webhook] Echo received without valid authorPsid:', webhookEvent);
            continue;
          }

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

          // A. Cancel any scheduled Emma debounce turn & turn off typing dots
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

        // Get the sender PSID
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
        
        // Check if the event is a message
        if (senderPsid && (incomingText || hasAttachments)) {
          console.log(`💬 Received Messenger message from ${senderPsid}: "${incomingText}"${hasAttachments ? ` (${attachments.length} attachment(s))` : ''}`);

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

          // 1b. Asynchronously fetch real Meta author profile & attach to chatLog
          void findOrCreateSocialLead({
            senderPsid,
            platform: 'messenger',
            initialMessage: incomingText,
            chatLogId: chatLog._id.toString(),
          });

          // 2. A user who said STOP and writes again gets replies again (human takeovers stay off).
          if (chatLog.agentEnabled === false && (await resumeAgentAfterOptOut(chatLog._id, incomingText))) {
            chatLog.agentEnabled = true;
          }

          // If human has taken over (agentEnabled === false), do NOT enqueue Emma!
          if (chatLog.agentEnabled === false) {
            console.log(`👤 [Messenger Webhook] Human Takeover is active for ${senderPsid}; message logged, skipping Emma reply.`);
            continue;
          }

          // 3. Schedule non-blocking debounce in memory:
          enqueueMessengerTurn({
            senderPsid,
            incomingText,
            attachments,
            engine: 'standard',
            chatLogId: chatLog._id.toString(),
          });
        }
      }

      // Return a '200 OK' response to all requests
      return new NextResponse('EVENT_RECEIVED', { status: 200 });
    } else {
      // Return a '404 Not Found' if event is not from a page subscription
      return new NextResponse('Not Found', { status: 404 });
    }
  } catch (error) {
    console.error('Error in Webhook POST handler:', error);
    return new NextResponse('Internal Server Error', { status: 500 });
  }
}
