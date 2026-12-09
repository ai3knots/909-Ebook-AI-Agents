import { sendMessageToMeta, sendSenderActionToMeta, calculateTypingDelayMs, waitWithTypingIndicator } from '@/lib/meta';
import { executeChatToCallAgent } from '@/chat_to_call';
import { executeChatAgent } from '@/agent';
import { isEmmaChannelEnabled } from '@/lib/emmaSettings';
import { getLiveChatDelayConfig } from '@/actions/chatConfig.actions';
import { calculatePhaseSplit } from '@/lib/chatConfig';
import ChatLogModel from '@/models/ChatLog';

interface PendingTurn {
  senderPsid: string;
  texts: string[];
  attachments: { type: 'image' | 'video' | 'audio' | 'file'; url: string }[];
  engine: 'chat-to-call' | 'standard';
  timerId: NodeJS.Timeout;
  chatLogId: string;
  firstReceivedAt: number;
}

// Global in-memory map to survive hot-reloads in development
declare global {
  // eslint-disable-next-line no-var
  var __messengerPendingTurns: Map<string, PendingTurn> | undefined;
}

const pendingTurns = globalThis.__messengerPendingTurns || new Map<string, PendingTurn>();
if (process.env.NODE_ENV !== 'production') {
  globalThis.__messengerPendingTurns = pendingTurns;
}

/**
 * Cancels any scheduled AI reply for a given senderPsid.
 * Used when a human agent replies from the CRM or takes over the conversation.
 */
export function cancelPendingMessengerTurn(senderPsid: string): boolean {
  const existing = pendingTurns.get(senderPsid);
  if (existing) {
    clearTimeout(existing.timerId);
    pendingTurns.delete(senderPsid);
    console.log(`🛑 [Messenger Debounce] Cancelled pending turn for ${senderPsid} (Human action/CRM update).`);
    // Ensure typing indicator is cleared if it was active
    sendSenderActionToMeta(senderPsid, 'typing_off').catch(() => {});
    return true;
  }
  return false;
}

export interface EnqueueDebounceParams {
  senderPsid: string;
  incomingText: string;
  attachments?: { type: 'image' | 'video' | 'audio' | 'file'; url: string }[];
  engine?: 'chat-to-call' | 'standard';
  chatLogId: string;
}

/**
 * Enqueues an incoming Messenger message with non-blocking in-memory debouncing:
 * 1. Sends 'mark_seen' immediately (user sees read receipt).
 * 2. Does NOT show typing dots immediately (silent human-like reading pause).
 * 3. Batches rapid messages from the same user within the configured delay window.
 * 4. At the end of the silent pause, turns on typing dots and executes Emma with all buffered messages.
 * 5. Sends the reply once the configured delay completes.
 */
export async function enqueueMessengerTurn({
  senderPsid,
  incomingText,
  attachments = [],
  engine = 'chat-to-call',
  chatLogId,
}: EnqueueDebounceParams): Promise<void> {
  // 1. Immediately acknowledge read receipt to Meta (mark_seen)
  // CRITICAL: Do NOT start typing immediately. User sees blue "Seen" indicator first.
  sendSenderActionToMeta(senderPsid, 'mark_seen').catch((err) => {
    console.warn(`[Messenger Debounce] Failed to send mark_seen to ${senderPsid}:`, err?.message || err);
  });

  // Fetch dynamic delay configuration from MongoDB (cached for speed)
  const { delayEnabled, delaySeconds } = await getLiveChatDelayConfig();
  const effectiveDelaySeconds = delayEnabled ? delaySeconds : 0;
  const { silentSeconds, typingSeconds } = calculatePhaseSplit(effectiveDelaySeconds);
  const silentReadingPauseMs = silentSeconds * 1000;
  const targetTypingMs = typingSeconds * 1000;

  const existing = pendingTurns.get(senderPsid);

  if (existing) {
    // Rapid message arrived: cancel old timer, merge texts and attachments
    clearTimeout(existing.timerId);
    if (incomingText.trim()) {
      existing.texts.push(incomingText.trim());
    }
    if (attachments.length > 0) {
      existing.attachments.push(...attachments);
    }
    existing.chatLogId = chatLogId;
    console.log(`🔄 [Messenger Debounce] Debouncing for ${senderPsid}: Batched ${existing.texts.length} message(s). Resetting ${effectiveDelaySeconds}s timer.`);
  } else {
    // New turn
    const texts = incomingText.trim() ? [incomingText.trim()] : [];
    pendingTurns.set(senderPsid, {
      senderPsid,
      texts,
      attachments: [...attachments],
      engine,
      timerId: null as any,
      chatLogId,
      firstReceivedAt: Date.now(),
    });
    console.log(`⏳ [Messenger Debounce] Scheduled turn for ${senderPsid}: ${effectiveDelaySeconds}s total delay (${silentSeconds}s silent reading + ${typingSeconds}s typing).`);
  }

  const currentTurn = pendingTurns.get(senderPsid)!;

  // Schedule execution non-blockingly on the Node.js event loop
  currentTurn.timerId = setTimeout(async () => {
    pendingTurns.delete(senderPsid);

    try {
      // 1. Verify channel toggles & Human Takeover status before doing anything
      const messengerOn = await isEmmaChannelEnabled('messenger');
      if (!messengerOn) {
        console.log(`⏸️ [Messenger Debounce] Emma globally OFF for Messenger; skipping scheduled reply for ${senderPsid}.`);
        return;
      }

      const latestChat = await ChatLogModel.findById(currentTurn.chatLogId).select('agentEnabled chatOutcome').lean();
      if (latestChat && latestChat.agentEnabled === false) {
        console.log(`👤 [Messenger Debounce] Human takeover active; skipping Emma for ${senderPsid}.`);
        return;
      }

      // 2. NOW start typing dots (after the silent reading pause has elapsed)
      console.log(`✍️ [Messenger Debounce] Silent pause over for ${senderPsid}. Now displaying typing dots...`);
      await sendSenderActionToMeta(senderPsid, 'typing_on');
      const typingStartedAt = Date.now();

      // Combine all buffered user messages into one coherent prompt
      const combinedUserMessage = currentTurn.texts.join('\n');
      const combinedAttachments = currentTurn.attachments;

      // 3. Execute AI Agent concurrently with the typing indicator
      let repliesToSend: string[] = [];
      let stage: string | undefined;

      if (currentTurn.engine === 'chat-to-call') {
        const result = await executeChatToCallAgent({
          sessionId: senderPsid,
          userMessage: combinedUserMessage || '[User sent an attachment]',
          attachments: combinedAttachments,
          platform: 'messenger',
          chatType: 'SMM',
          skipPersistUserMessage: true,
        });
        repliesToSend = (result.replies && result.replies.length > 0)
          ? result.replies
          : (result.reply ? [result.reply] : []);
        stage = result.stage;
      } else {
        const result = await executeChatAgent({
          sessionId: senderPsid,
          userMessage: combinedUserMessage || '[User sent an attachment]',
          platform: 'messenger',
          chatType: 'SMM',
          skipPersistUserMessage: true,
        });
        repliesToSend = (result.replies && result.replies.length > 0)
          ? result.replies
          : (result.reply ? [result.reply] : []);
      }

      const cleanReplies = repliesToSend.map((r) => (r || '').trim()).filter(Boolean);
      if (cleanReplies.length === 0) {
        await sendSenderActionToMeta(senderPsid, 'typing_off');
        return;
      }

      // 4. Send replies with natural character-based typing duration
      for (let i = 0; i < cleanReplies.length; i++) {
        const bubble = cleanReplies[i];
        if (!bubble) continue;

        if (i > 0) {
          // Multi-bubble: brief pause between bubbles, then type based on char count
          await new Promise((resolve) => setTimeout(resolve, 800));
          const followUpTypingMs = calculateTypingDelayMs(bubble, true);
          console.log(`⏳ [Messenger Debounce] Typing follow-up bubble ${i + 1} (${bubble.length} chars) for ${followUpTypingMs}ms...`);
          await waitWithTypingIndicator(senderPsid, followUpTypingMs, 'messenger');
        } else {
          // First bubble: Ensure total time reaches the configured delay window
          const naturalTypingMs = calculateTypingDelayMs(bubble, false);
          const typingElapsed = Date.now() - typingStartedAt;
          const minTypingFloor = effectiveDelaySeconds === 0 ? 300 : Math.min(targetTypingMs, 3000);
          const remainingTypingMs = Math.max(naturalTypingMs - typingElapsed, minTypingFloor);

          console.log(`⏳ [Messenger Debounce] Typing bubble 1 (${bubble.length} chars) for ${remainingTypingMs}ms...`);
          await waitWithTypingIndicator(senderPsid, remainingTypingMs, 'messenger');
        }

        const sent = await sendMessageToMeta(senderPsid, bubble);
        if (!sent.success) {
          console.error(`❌ [Messenger Debounce] Meta send failed for bubble ${i + 1} to ${senderPsid}:`, sent.error);
        } else {
          console.log(`📤 [Messenger Debounce] Sent Emma bubble ${i + 1}/${repliesToSend.length} to ${senderPsid} [Stage: ${stage || 'N/A'}]`);
        }
      }

      // Check if call was triggered
      const updatedLog = await ChatLogModel.findById(currentTurn.chatLogId).select('chatOutcome').lean();
      if (updatedLog?.chatOutcome === 'Call Triggered') {
        console.log(`📞 [Messenger Debounce] Autonomous live call placed for ${senderPsid}!`);
      }

      // 5. Turn off typing indicator
      await sendSenderActionToMeta(senderPsid, 'typing_off');
    } catch (err: any) {
      console.error(`❌ [Messenger Debounce] Error executing turn for ${senderPsid}:`, err?.message || err);
      sendSenderActionToMeta(senderPsid, 'typing_off').catch(() => {});
    }
  }, silentReadingPauseMs);
}
