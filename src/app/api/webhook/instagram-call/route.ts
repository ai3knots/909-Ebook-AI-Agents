import { NextResponse } from 'next/server';
import { executeChatToCallAgent } from '@/chat_to_call';
import { sendMessageToMeta, sendSenderActionToMeta, calculateTypingDelayMs, waitWithTypingIndicator, isRecentBotMid, isRecentCrmAdminMid } from '@/lib/meta';
import { appendChatMessage } from '@/lib/chatLog';
import connectDB from '@/lib/mongodb';
import ChatLogModel from '@/models/ChatLog';
import { isEmmaChannelEnabled, withChatSessionLock } from '@/lib/emmaSettings';
import { findOrCreateSocialLead } from '@/lib/metaProfile';
import { waitUntil } from '@vercel/functions';
import { recordReadReceipt } from '@/lib/followUp/receipts';
import { recordMetaWebhookReaction } from '@/lib/chatReactions';
import { handleMetaWebhookVerify, verifyMetaWebhookSignature } from '@/lib/metaWebhook';
import { resumeAgentAfterOptOut } from '@/services/chat/optOutResume.service';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/**
 * GET /api/webhook/instagram-call
 * Meta Webhook verification handshake or public health check for Instagram (no customer PII).
 */
export async function GET(request: Request) {
  const verification = handleMetaWebhookVerify(request, 'Instagram-Call Webhook');
  if (verification) return verification;

  let instagramEnabled = true;
  try {
    await connectDB();
    instagramEnabled = await isEmmaChannelEnabled('instagram');
  } catch (e: unknown) {
    console.error('Diagnostic error in Instagram webhook GET:', e);
  }

  return NextResponse.json({
    status: 'active',
    endpoint: '/api/webhook/instagram-call',
    platform: 'instagram',
    instagramEmmaEnabled: instagramEnabled,
    tokenConfigured: Boolean(process.env.INSTAGRAM_META_API || process.env.META_API),
    timestamp: new Date().toISOString(),
  });
}

/**
 * POST /api/webhook/instagram-call
 * Ingests Instagram Direct events and routes them through the Chat-to-Call engine
 * with real-time mark_seen, typing_on, and autonomous outbound call dispatch.
 */
export async function POST(request: Request) {
  try {
    const rawBody = await request.text();
    const signature = request.headers.get('x-hub-signature-256');
    if (!verifyMetaWebhookSignature(rawBody, signature)) {
      console.warn('❌ [Instagram-Call Webhook] Invalid X-Hub-Signature-256 header.');
      return new NextResponse('Invalid Signature', { status: 401 });
    }
    const body = JSON.parse(rawBody || '{}');

    // -------------------------------------------------------------
    // Direct REST Testing Support (e.g. curl / Postman without Meta)
    // -------------------------------------------------------------
    if (body.test === true || (!body.object && body.senderPsid && body.message)) {
      const testPsid = body.senderPsid || `test_ig_${Date.now()}`;
      const testMsg = body.message.trim();

      console.log(`🧪 [Instagram-Call Webhook] Direct REST test received for ${testPsid}: "${testMsg}"`);

      const result = await executeChatToCallAgent({
        sessionId: testPsid,
        userMessage: testMsg,
        platform: 'instagram',
        chatType: 'SMM',
      });

      return NextResponse.json({
        success: true,
        source: 'direct_test',
        platform: 'instagram',
        sessionId: testPsid,
        reply: result.reply,
        stage: result.stage,
      });
    }

    // -------------------------------------------------------------
    // Standard Meta Webhook Event Processing for Instagram
    // (object can be 'instagram' or 'page' depending on Meta app config)
    // -------------------------------------------------------------
    if (body.object === 'instagram' || body.object === 'page') {
      for (const entry of body.entry || []) {
        const webhookEvent = entry.messaging?.[0];
        if (!webhookEvent) continue;

        // "Seen" receipts: remember when the author opened our messages (used by follow-ups), then move on.
        if (webhookEvent.read) {
          await recordReadReceipt(webhookEvent, 'instagram');
          continue;
        }

        // "Reaction" events: customer or admin reacted with an emoji
        if (webhookEvent.reaction) {
          await recordMetaWebhookReaction(webhookEvent, 'instagram');
          continue;
        }

        // Handle echo messages (messages sent by the account/consultant)
        if (webhookEvent.message?.is_echo) {
          const mid = webhookEvent.message?.mid;
          if (isRecentBotMid(mid) || isRecentCrmAdminMid(mid)) {
            continue;
          }

          // Human takeover from Instagram Direct / Meta Business Suite
          const pageId = entry.id;
          const authorPsid = webhookEvent.recipient?.id === pageId
            ? webhookEvent.sender?.id
            : (webhookEvent.recipient?.id || webhookEvent.sender?.id);

          if (!authorPsid) continue;

          const rawAttachments = webhookEvent.message?.attachments || [];
          const attachments = rawAttachments
            .filter((att: any) => att?.payload?.url)
            .map((att: any) => ({
              type: (att.type === 'image' ? 'image' : att.type || 'image') as 'image' | 'video' | 'audio' | 'file',
              url: att.payload.url,
            }));

          const humanText = (webhookEvent.message?.text || '').trim() || (attachments.length > 0 ? '[Shared media]' : '');

          console.log(`👤 [Instagram Human Takeover] Consultant messaged ${authorPsid}: "${humanText}". Taking over conversation...`);

          await appendChatMessage({
            senderPsid: authorPsid,
            platform: 'instagram',
            chatType: 'SMM',
            role: 'admin',
            content: humanText || '[Message sent by consultant]',
            attachments,
            mid,
          });

          await connectDB();
          await ChatLogModel.findOneAndUpdate(
            { senderPsid: authorPsid, platform: 'instagram' },
            {
              $set: {
                agentEnabled: false,
                chatOutcome: 'Human Takeover',
              },
            },
            { sort: { updatedAt: -1 } }
          );

          console.log(`✅ [Instagram Human Takeover] Emma auto-disabled and human message synced for ${authorPsid}.`);
          continue;
        }

        const senderPsid = webhookEvent.sender?.id;
        const incomingMid = webhookEvent.message?.mid;
        const rawAttachments = webhookEvent.message?.attachments || [];
        const attachments = rawAttachments
          .filter((att: any) => att?.payload?.url)
          .map((att: any) => ({
            type: (att.type === 'image' ? 'image' : att.type || 'image') as 'image' | 'video' | 'audio' | 'file',
            url: att.payload.url,
          }));

        const hasAttachments = attachments.length > 0;
        const incomingText = webhookEvent.message?.text || (hasAttachments ? '[Sent an image]' : '');

        if (senderPsid && (incomingText || hasAttachments)) {
          console.log(
            `💬 [Instagram-Call Webhook] Message from IG user ${senderPsid}: "${incomingText}"${
              hasAttachments ? ` (${attachments.length} attachment(s))` : ''
            }`
          );

          // Process in background using waitUntil to guarantee fast response to Meta
          waitUntil(
            withChatSessionLock(senderPsid, async () => {
              try {
                // 1. Immediately persist incoming user turn to MongoDB with platform 'instagram'
                const chatLog = await appendChatMessage({
                  senderPsid,
                  platform: 'instagram',
                  chatType: 'SMM',
                  role: 'user',
                  content: incomingText,
                  attachments,
                  mid: incomingMid,
                });

                // 1b. Fetch real author profile & attach to chatLog
                await findOrCreateSocialLead({
                  senderPsid,
                  platform: 'instagram',
                  initialMessage: incomingText,
                  chatLogId: chatLog._id.toString(),
                });

                // 2. Check channel toggles & Human Takeover state
                const igOn = await isEmmaChannelEnabled('instagram');
                // A user who said STOP and writes again gets replies again (human takeovers stay off).
                await resumeAgentAfterOptOut(chatLog._id, incomingText);
                const latest = await ChatLogModel.findById(chatLog._id).select('agentEnabled chatOutcome').lean();

                if (!igOn) {
                  console.log(`⏸️ [Instagram-Call Webhook] Emma is turned OFF globally for Instagram; message saved only for ${senderPsid}.`);
                  return;
                }

                if (latest && latest.agentEnabled === false) {
                  console.log(`👤 [Instagram-Call Webhook] Human takeover active; Emma skipped for ${senderPsid}.`);
                  return;
                }

                // 3. Mark message as seen immediately
                await sendSenderActionToMeta(senderPsid, 'mark_seen', undefined, 'instagram');

                // 4. Natural human reading delay (350ms - 650ms) before typing dots
                const readingDelayMs = Math.min(Math.max(300 + incomingText.length * 4, 350), 650);

                // Run executeChatToCallAgent concurrently with reading pause
                const agentResponsePromise = executeChatToCallAgent({
                  sessionId: senderPsid,
                  userMessage: incomingText,
                  attachments,
                  platform: 'instagram',
                  chatType: 'SMM',
                  skipPersistUserMessage: true,
                });

                // Wait reading pause, then display typing dots
                await new Promise((resolve) => setTimeout(resolve, readingDelayMs));
                await sendSenderActionToMeta(senderPsid, 'typing_on', undefined, 'instagram');
                const typingStartedAt = Date.now();

                // 5. Await Chat-to-Call Agent response
                const agentResponse = await agentResponsePromise;
                const repliesToSend: string[] = (agentResponse.replies && agentResponse.replies.length > 0)
                  ? agentResponse.replies
                  : (agentResponse.reply ? [agentResponse.reply] : []);

                const cleanReplies = repliesToSend.map((r) => (r || '').trim()).filter(Boolean);
                if (cleanReplies.length === 0) {
                  await sendSenderActionToMeta(senderPsid, 'typing_off', undefined, 'instagram');
                  return;
                }

                for (let i = 0; i < cleanReplies.length; i++) {
                  const bubble = cleanReplies[i];

                  if (i > 0) {
                    // Multi-bubble: brief natural pause between bubbles, then type based on characters
                    await new Promise((resolve) => setTimeout(resolve, 800));
                    const followUpTypingMs = calculateTypingDelayMs(bubble, true);
                    console.log(`⏳ [Instagram-Call Webhook] Typing follow-up bubble ${i + 1} (${bubble.length} chars) for ${followUpTypingMs}ms...`);
                    await waitWithTypingIndicator(senderPsid, followUpTypingMs, 'instagram');
                  } else {
                    // First bubble: Calculate natural typing duration based on character count
                    const targetTypingMs = calculateTypingDelayMs(bubble, false);
                    const typingElapsed = Date.now() - typingStartedAt;
                    // Ensure typing indicator is visibly shown for at least 2500ms (2.5s) even if LLM took long
                    const remainingTypingMs = Math.max(targetTypingMs - typingElapsed, 2500);

                    console.log(`⏳ [Instagram-Call Webhook] Natural typing delay for bubble 1 (${bubble.length} chars): target=${targetTypingMs}ms, elapsed=${typingElapsed}ms, waiting=${remainingTypingMs}ms...`);
                    await waitWithTypingIndicator(senderPsid, remainingTypingMs, 'instagram');
                  }

                  const sent = await sendMessageToMeta(senderPsid, bubble, undefined, undefined, 'instagram');
                  if (!sent.success) {
                    console.error(`❌ [Instagram-Call Webhook] Meta send failed for bubble ${i + 1}/${repliesToSend.length} to ${senderPsid}:`, sent.error);
                  } else {
                    console.log(`✅ [Instagram-Call Webhook] Sent bubble ${i + 1}/${repliesToSend.length} to ${senderPsid}`);
                  }
                }

                // Autonomous call notification & typing cleanup
                const updatedLog = await ChatLogModel.findById(chatLog._id).select('chatOutcome').lean();
                if (updatedLog?.chatOutcome === 'Call Triggered') {
                  console.log(`📞 [Instagram-Call Webhook] Autonomous live call placed for ${senderPsid}!`);
                }

                await sendSenderActionToMeta(senderPsid, 'typing_off', undefined, 'instagram');
              } catch (err: any) {
                console.error(`❌ [Instagram-Call Webhook] Processing error for ${senderPsid}:`, err);
              }
            })
          );
        }
      }

      // Return 200 OK immediately so Meta doesn't retry
      return new NextResponse('EVENT_RECEIVED', { status: 200 });
    }

    return new NextResponse('Not Found', { status: 404 });
  } catch (error: any) {
    console.error('❌ [Instagram-Call Webhook] Unexpected error:', error);
    return new NextResponse('EVENT_RECEIVED', { status: 200 });
  }
}
