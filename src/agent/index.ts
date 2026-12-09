import connectDB from '@/lib/mongodb';
import ChatLogModel, { IChatLog, IChatMessage } from '@/models/ChatLog';
import LeadModel from '@/models/Lead';
import { alexChatGraph } from './graph';
import { HumanMessage, AIMessage, BaseMessage } from '@langchain/core/messages';
import { generateChatSummaryAction } from '@/actions/chat.actions';
import {
  isOptOutOrStopMessage,
  CANONICAL_OPT_OUT_REPLY,
  isAccidentalClickOrNoInterest,
  CANONICAL_ACCIDENTAL_CLICK_REPLY,
} from '@/lib/optOut';
import { isRedundantFarewell } from '@/lib/farewellGuard';
import { cancelPendingMessengerTurn } from '@/lib/messengerDebounce';
import type { ChatAgentOptions, ChatAgentResponse } from '@/types/agent';

export type { ChatAgentOptions, ChatAgentResponse };

/**
 * High-level entrypoint for the Alex LangGraph Chat Agent
 */
export async function executeChatAgent({
  sessionId,
  userMessage,
  platform = 'web',
  chatType,
  skipPersistUserMessage = false,
}: ChatAgentOptions): Promise<ChatAgentResponse> {
  await connectDB();

  // 1. Fetch past conversation history from MongoDB ChatLog
  let chatLog = await ChatLogModel.findOne({
    senderPsid: sessionId,
    platform: platform,
  }).sort({ updatedAt: -1 });

  // 1a. CRITICAL FAST-PATH: STOP / UNSUBSCRIBE / OPT-OUT DETECTION
  if (isOptOutOrStopMessage(userMessage)) {
    console.log(
      `🛑 [Standard Agent] Explicit STOP / Opt-out command received for session ${sessionId}: "${userMessage}". Unsubscribing author and auto-disabling Emma.`
    );

    cancelPendingMessengerTurn(sessionId);

    const now = new Date();
    const newTurns: IChatMessage[] = [];
    if (!skipPersistUserMessage) {
      newTurns.push({ role: 'user', content: userMessage, timestamp: now });
    }
    newTurns.push({
      role: 'agent',
      content: CANONICAL_OPT_OUT_REPLY,
      timestamp: new Date(now.getTime() + 200),
    });

    chatLog = await ChatLogModel.findOneAndUpdate(
      chatLog?._id ? { _id: chatLog._id } : { senderPsid: sessionId, platform },
      {
        $setOnInsert: {
          senderPsid: sessionId,
          platform: platform as any,
          chatType: (chatType || 'SMM') as any,
          conversationStage: 'INITIAL_ENGAGEMENT',
        },
        $push: { messages: { $each: newTurns } },
        $set: {
          chatStatus: 'completed',
          agentEnabled: false,
          chatOutcome: 'Opted Out / Unsubscribed',
          followUpRequired: false,
          updatedAt: now,
        },
      },
      { upsert: true, returnDocument: 'after', sort: { updatedAt: -1 } }
    );

    if (chatLog?.leadId) {
      try {
        await LeadModel.updateOne(
          { _id: chatLog.leadId },
          { $set: { followUpStatus: 'opt_out', callStatus: 'failed' } }
        );
      } catch (err: any) {
        console.warn(`[Standard Agent] Could not update lead opt_out status:`, err?.message || err);
      }
    }

    return {
      reply: CANONICAL_OPT_OUT_REPLY,
      replies: [CANONICAL_OPT_OUT_REPLY],
      sessionId,
      platform,
      chatLogId: chatLog!._id.toString(),
    };
  }

  // 1b. CRITICAL FAST-PATH: ACCIDENTAL AD CLICK / ZERO INTEREST / AD COMPLAINT
  if (isAccidentalClickOrNoInterest(userMessage)) {
    console.log(
      `🛑 [Standard Agent] Accidental ad click / no-interest detected for session ${sessionId}: "${userMessage}". Auto-disabling Emma and closing chat gracefully.`
    );

    cancelPendingMessengerTurn(sessionId);

    const now = new Date();
    const newTurns: IChatMessage[] = [];
    if (!skipPersistUserMessage) {
      newTurns.push({ role: 'user', content: userMessage, timestamp: now });
    }
    newTurns.push({
      role: 'agent',
      content: CANONICAL_ACCIDENTAL_CLICK_REPLY,
      timestamp: new Date(now.getTime() + 200),
    });

    chatLog = await ChatLogModel.findOneAndUpdate(
      chatLog?._id ? { _id: chatLog._id } : { senderPsid: sessionId, platform },
      {
        $setOnInsert: {
          senderPsid: sessionId,
          platform: platform as any,
          chatType: (chatType || 'SMM') as any,
          conversationStage: 'INITIAL_ENGAGEMENT',
        },
        $push: { messages: { $each: newTurns } },
        $set: {
          chatStatus: 'completed',
          agentEnabled: false,
          chatOutcome: 'Opted Out / Unsubscribed',
          followUpRequired: false,
          updatedAt: now,
        },
      },
      { upsert: true, returnDocument: 'after', sort: { updatedAt: -1 } }
    );

    if (chatLog?.leadId) {
      try {
        await LeadModel.updateOne(
          { _id: chatLog.leadId },
          { $set: { followUpStatus: 'opt_out', callStatus: 'failed' } }
        );
      } catch (err: any) {
        console.warn(`[Standard Agent] Could not update lead opt_out status:`, err?.message || err);
      }
    }

    return {
      reply: CANONICAL_ACCIDENTAL_CLICK_REPLY,
      replies: [CANONICAL_ACCIDENTAL_CLICK_REPLY],
      sessionId,
      platform,
      chatLogId: chatLog!._id.toString(),
    };
  }

  // 1c. FAREWELL & ANTI-LOOP GUARD
  if (isRedundantFarewell(userMessage, chatLog)) {
    console.log(
      `🛑 [Standard Agent] Redundant farewell / acknowledgment detected for session ${sessionId}: "${userMessage}". Final sign-off already delivered. Ending turn silently without looping.`
    );

    cancelPendingMessengerTurn(sessionId);

    const now = new Date();
    if (!skipPersistUserMessage && chatLog) {
      const updatedFarewell = await ChatLogModel.findByIdAndUpdate(
        chatLog._id,
        {
          $push: {
            messages: {
              role: 'user',
              content: userMessage,
              timestamp: now,
            },
          },
          $set: {
            chatStatus: 'completed',
            updatedAt: now,
          },
        },
        { returnDocument: 'after' }
      );
      if (updatedFarewell) chatLog = updatedFarewell;
    }

    return {
      reply: '',
      replies: [],
      sessionId,
      platform,
      chatLogId: chatLog?._id ? chatLog._id.toString() : undefined,
    };
  }

  const pastMessages: BaseMessage[] = [];
  let hoursSinceLastMessage = 0;

  if (chatLog && Array.isArray(chatLog.messages)) {
    if (chatLog.messages.length > 0) {
      const gapFrom =
        skipPersistUserMessage && chatLog.messages.length > 1
          ? chatLog.messages[chatLog.messages.length - 2]
          : chatLog.messages[chatLog.messages.length - 1];
      if (gapFrom?.timestamp) {
        hoursSinceLastMessage = (new Date().getTime() - new Date(gapFrom.timestamp).getTime()) / (1000 * 60 * 60);
      }
    }

    // Convert the last 15 messages into LangChain messages
    const recentTurns = chatLog.messages.slice(-15);
    for (const msg of recentTurns) {
      if (msg.role === 'user') {
        pastMessages.push(new HumanMessage(msg.content));
      } else if (msg.role === 'agent') {
        pastMessages.push(new AIMessage(msg.content));
      } else if (msg.role === 'admin') {
        pastMessages.push(new AIMessage(`[CRM staff already told the customer]: ${msg.content}`));
      }
    }
  }

  // 2. Add current incoming user message (skip if webhook already persisted it into history)
  const lastPersisted = chatLog?.messages?.[chatLog.messages.length - 1];
  const alreadyInHistory =
    skipPersistUserMessage &&
    lastPersisted?.role === 'user' &&
    lastPersisted.content === userMessage;

  let finalUserMessage = userMessage;
  if (hoursSinceLastMessage >= 12) {
    finalUserMessage = `[SYSTEM NOTE: The user has returned after a delay of ${Math.round(hoursSinceLastMessage)} hours. Before continuing with the current conversation stage, acknowledge their return politely (e.g. "Welcome back!", "Glad to see you again!"), briefly recap where you left off if appropriate, and then naturally transition back to the current goal.]\n\n${userMessage}`;
  }

  if (!alreadyInHistory) {
    pastMessages.push(new HumanMessage(finalUserMessage));
  } else if (hoursSinceLastMessage >= 12 && pastMessages.length > 0) {
    pastMessages[pastMessages.length - 1] = new HumanMessage(finalUserMessage);
  }

  // 3. Execute the LangGraph State Machine
  console.log(`🤖 [LangGraph Agent] Executing turn for Session [${sessionId}] (${platform})...`);
  let finalReply = "Thanks for your message — I am here to help with publishing. What kind of book are you working on?";
  let newStage = (chatLog?.conversationStage || 'INITIAL_ENGAGEMENT') as IChatLog['conversationStage'];

  try {
    const graphResult = await alexChatGraph.invoke({
      messages: pastMessages,
      conversationStage: chatLog?.conversationStage || 'INITIAL_ENGAGEMENT',
    });

    newStage = (graphResult.conversationStage || newStage) as IChatLog['conversationStage'];
    const resultMessages = graphResult.messages;
    for (let i = resultMessages.length - 1; i >= 0; i--) {
      const msg = resultMessages[i];
      if (msg._getType() === 'ai' && typeof msg.content === 'string' && msg.content.trim()) {
        finalReply = msg.content.trim();
        break;
      }
    }
  } catch (error) {
    console.error(`[LangGraph Agent] Turn failed for ${sessionId}:`, error);
  }

  // 3.5 Sanitize hallucinated "number on file" when no phone number exists
  const hasPhoneInHistory =
    (chatLog?.messages || []).some((m) => {
      if (m.role === 'user') {
        const d = m.content.replace(/\D/g, '');
        return d.length >= 10 && d.length <= 15;
      }
      return false;
    }) || /[0-9]{10,15}/.test(userMessage.replace(/\D/g, ''));

  if (!hasPhoneInHistory) {
    const lower = finalReply.toLowerCase();
    if (
      lower.includes('have your number on file') ||
      lower.includes('have your number') ||
      lower.includes('already have your number')
    ) {
      console.warn(`⚠️ [Agent] Intercepted hallucinated "number on file" response for session ${sessionId}. Replacing with polite closing.`);
      finalReply = "No problem at all! Feel free to reach back out to us whenever you are ready. Wishing you all the best!";
    }
  }

  // 4. Determine introductory message on starting turn
  const existingMessages = chatLog?.messages || [];
  const existingUserCount = existingMessages.filter((m) => m.role === 'user').length;
  const isFirstMessage = skipPersistUserMessage
    ? existingUserCount <= 1 && existingMessages.filter((m) => m.role === 'agent').length === 0
    : existingUserCount === 0;

  const introGreeting = "Hello! I am Emma, hope you are doing good.";
  let finalReplies: string[] = [];
  const lowerReply = finalReply.toLowerCase();
  const alreadyHasIntro = lowerReply.includes("i am emma") || lowerReply.includes("this is emma");

  const isAccidentalOrExit =
    isOptOutOrStopMessage(userMessage) ||
    isAccidentalClickOrNoInterest(userMessage) ||
    /\b(accident|mistake|by accident|wrong (person|click|number|page)|didn'?t mean|typed this.*last night)\b/i.test(
      userMessage
    ) ||
    lowerReply.includes("no worries at all") ||
    lowerReply.includes("have a wonderful day") ||
    lowerReply.includes("have a great day") ||
    lowerReply.includes("unsubscribed");

  if (isAccidentalOrExit) {
    // Single clean exit message - DO NOT split into multiple bubbles or ping-pong
    finalReplies = [finalReply.trim()];
  } else if (alreadyHasIntro) {
    const parts = finalReply.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
    if (parts.length >= 2) {
      finalReplies = parts;
    } else {
      const match = finalReply.match(/^([\s\S]*?(?:i am emma|this is emma)[^.!?]*[.!?])\s*([\s\S]*)$/i);
      if (match && match[2]?.trim()) {
        finalReplies = [match[1].trim(), match[2].trim()];
      } else {
        finalReplies = [finalReply];
      }
    }
  } else if (isFirstMessage && !isAccidentalOrExit) {
    finalReplies = [introGreeting, finalReply];
  } else {
    finalReplies = [finalReply];
  }

  const combinedReply = finalReplies.join('\n\n');

  // 5. Persist the turn to MongoDB
  const now = new Date();
  const newTurns: IChatMessage[] = [];
  if (!skipPersistUserMessage) {
    newTurns.push({ role: 'user', content: userMessage, timestamp: now });
  }
  for (let i = 0; i < finalReplies.length; i++) {
    newTurns.push({
      role: 'agent',
      content: finalReplies[i],
      timestamp: new Date(now.getTime() + (i + 1) * 200),
    });
  }

  const resolvedChatType = chatType || (platform === 'messenger' ? 'SMM' : 'Live');
  const allMsgs = [...(chatLog?.messages || []), ...newTurns];

  // Check if contact info was captured in this conversation
  const transcriptLower = allMsgs.map(m => m.content).join(' ').toLowerCase();
  const hasPhone = /\+?\d{1,4}?[-.\s]?\(?\d{1,3}?\)?[-.\s]?\d{1,4}[-.\s]?\d{1,4}[-.\s]?\d{1,9}/.test(transcriptLower);
  const hasEmail = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/.test(transcriptLower);

  const setFields: Record<string, any> = {
    conversationStage: newStage,
    chatStatus: 'ongoing',
    updatedAt: now,
  };
  if (!chatLog?.chatType) {
    setFields.chatType = resolvedChatType;
  }

  if (isAccidentalOrExit) {
    setFields.chatOutcome = 'Opted Out / Unsubscribed';
    setFields.agentEnabled = false;
    setFields.followUpRequired = false;
    setFields.chatStatus = 'completed';
  } else if (hasPhone || hasEmail) {
    setFields.chatOutcome = 'Lead Captured';
  } else if (transcriptLower.includes('amazon') || transcriptLower.includes('kdp') || transcriptLower.includes('margin')) {
    setFields.chatOutcome = 'KDP Assistance';
  } else if (transcriptLower.includes('illustration') || transcriptLower.includes('cover')) {
    setFields.chatOutcome = 'Design Inquiry';
  } else {
    setFields.chatOutcome = 'Author Discovery';
  }

  // Auto-generate rolling summary only if full AI summary hasn't been generated yet
  const hasRealAiSummary = !!(chatLog?.rawWebhookPayload?.analysis?.summary);
  const firstUserMsg = allMsgs.find(m => m.role === 'user')?.content || 'Inquiry';
  const lastUserMsg = allMsgs.filter(m => m.role === 'user').slice(-1)[0]?.content || '';

  if (!hasRealAiSummary) {
    if (allMsgs.length <= 2) {
      setFields.chatSummary = `Initial author inquiry: "${firstUserMsg.slice(0, 100)}..."`;
    } else if (!chatLog?.chatSummary || chatLog.chatSummary.startsWith('Initial author inquiry') || chatLog.chatSummary.startsWith('Author exploring')) {
      setFields.chatSummary = `Author exploring publishing options. Discussed book details and requirements. Latest topic: "${lastUserMsg.slice(0, 80)}..."`;
    }
  }

  chatLog = await ChatLogModel.findOneAndUpdate(
    chatLog?._id ? { _id: chatLog._id } : { senderPsid: sessionId, platform },
    {
      $setOnInsert: {
        senderPsid: sessionId,
        platform,
        chatType: resolvedChatType,
      },
      $push: { messages: { $each: newTurns } },
      $set: setFields,
    },
    { upsert: true, returnDocument: 'after', sort: { updatedAt: -1 } }
  );

  const chatLogIdStr = chatLog!._id.toString();
  generateChatSummaryAction(chatLogIdStr).catch((err: any) => {
    console.warn(`[AutoSummary] Gemini analysis failed for ${chatLogIdStr}:`, err?.message || err);
  });

  return {
    reply: combinedReply,
    replies: finalReplies,
    sessionId,
    platform,
    chatLogId: chatLogIdStr,
  };
}
