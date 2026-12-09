import connectDB from '@/lib/mongodb';
import ChatLogModel, { IChatLog, IChatMessage } from '@/models/ChatLog';
import LeadModel from '@/models/Lead';
import { smmChatGraph } from './graph';
import { HumanMessage, AIMessage, BaseMessage } from '@langchain/core/messages';
import { activeChatSessionStore } from './contextStore';
import {
  isOptOutOrStopMessage,
  CANONICAL_OPT_OUT_REPLY,
  isAccidentalClickOrNoInterest,
  CANONICAL_ACCIDENTAL_CLICK_REPLY,
} from '@/lib/optOut';
import { isRedundantFarewell } from '@/lib/farewellGuard';
import { cancelPendingMessengerTurn } from '@/lib/messengerDebounce';
import type { ChatAgentOptions, ChatAgentResponse } from '@/types/agent';

export type SmmChatAgentOptions = ChatAgentOptions & {
  channel?: 'smm';
};

export type SmmChatAgentResponse = ChatAgentResponse & {
  channel: 'smm';
  callTriggered?: boolean;
};

/**
 * Executes the dedicated SMM Social Media LangGraph agent (Meta Messenger / Instagram)
 */
export async function executeSmmChatAgent({
  sessionId,
  userMessage,
  attachments = [],
  imageUrl,
  platform = 'messenger',
  chatType = 'SMM',
  skipPersistUserMessage = false,
}: SmmChatAgentOptions): Promise<SmmChatAgentResponse> {
  await connectDB();

  // 1. Fetch past conversation history from MongoDB ChatLog
  let chatLog = await ChatLogModel.findOne({
    senderPsid: sessionId,
  }).sort({ updatedAt: -1 });

  // 1a. Fast-path: STOP / UNSUBSCRIBE detection
  if (isOptOutOrStopMessage(userMessage)) {
    console.log(`🛑 [SMM Agent] STOP / Opt-out command received for session ${sessionId}: "${userMessage}".`);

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
      chatLog?._id ? { _id: chatLog._id } : { senderPsid: sessionId },
      {
        $setOnInsert: {
          senderPsid: sessionId,
          platform: 'messenger',
          chatType: 'SMM',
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

    return {
      sessionId,
      platform: platform || 'messenger',
      reply: CANONICAL_OPT_OUT_REPLY,
      replies: [CANONICAL_OPT_OUT_REPLY],
      stage: 'INITIAL_ENGAGEMENT',
      chatLogId: chatLog!._id.toString(),
      channel: 'smm',
      callTriggered: false,
    };
  }

  // 1b. Fast-path: Accidental ad click / no-interest detection
  if (isAccidentalClickOrNoInterest(userMessage)) {
    console.log(`🛑 [SMM Agent] Accidental ad click / no-interest detected for session ${sessionId}: "${userMessage}".`);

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
      chatLog?._id ? { _id: chatLog._id } : { senderPsid: sessionId },
      {
        $setOnInsert: {
          senderPsid: sessionId,
          platform: 'messenger',
          chatType: 'SMM',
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

    return {
      sessionId,
      platform: platform || 'messenger',
      reply: CANONICAL_ACCIDENTAL_CLICK_REPLY,
      replies: [CANONICAL_ACCIDENTAL_CLICK_REPLY],
      stage: 'INITIAL_ENGAGEMENT',
      chatLogId: chatLog!._id.toString(),
      channel: 'smm',
      callTriggered: false,
    };
  }

  // 2. Format past messages into LangChain BaseMessage objects
  const existingTurns = chatLog?.messages || [];
  const history: BaseMessage[] = [];

  for (const turn of existingTurns) {
    if (turn.role === 'user') {
      history.push(new HumanMessage(turn.content));
    } else if (turn.role === 'agent') {
      history.push(new AIMessage(turn.content));
    }
  }

  // Add the current incoming user turn
  let userContent: any = userMessage;
  const imageAttachment = (attachments as any[]).find((a: any) => a.type === 'image' && a.url) || (imageUrl ? { type: 'image', url: imageUrl } : null);

  if (imageAttachment && imageAttachment.url) {
    userContent = [
      { type: 'text', text: userMessage || 'I am sharing this image for my book.' },
      { type: 'image_url', image_url: { url: imageAttachment.url } },
    ];
  }

  history.push(new HumanMessage({ content: userContent }));

  const currentStage = chatLog?.conversationStage || 'INITIAL_ENGAGEMENT';

  // 3. Execute dedicated SMM graph inside context store
  const executionContext = {
    sessionId,
    channel: 'smm' as const,
    platform: 'messenger' as const,
    chatType: 'SMM' as const,
  };

  const finalState = await activeChatSessionStore.run(executionContext, async () => {
    return smmChatGraph.invoke({
      messages: history,
      conversationStage: currentStage,
    });
  });

  const nextStage = finalState.conversationStage || currentStage;

  // 4. Extract agent reply
  const lastAIMessage = [...finalState.messages]
    .reverse()
    .find((m: BaseMessage) => m._getType() === 'ai' && !('tool_calls' in m && (m as any).tool_calls?.length > 0));

  let rawReply = (lastAIMessage?.content as string) || "I'm here to help with your book publishing! How can I assist you today?";

  if (isRedundantFarewell(rawReply, existingTurns)) {
    rawReply = "I'm right here whenever you're ready to proceed with your book!";
  }

  const splitReplies = rawReply
    .split(/\n\s*\n/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);

  const now = new Date();
  const updatedTurns: IChatMessage[] = [];

  if (!skipPersistUserMessage) {
    updatedTurns.push({ role: 'user', content: userMessage, timestamp: now });
  }

  let turnOffset = 100;
  for (const singleReply of splitReplies) {
    updatedTurns.push({
      role: 'agent',
      content: singleReply,
      timestamp: new Date(now.getTime() + turnOffset),
    });
    turnOffset += 200;
  }

  // 5. Check if call was triggered
  const reloadedChat = await ChatLogModel.findOne({ senderPsid: sessionId }).lean();
  const callTriggered = reloadedChat?.chatOutcome === 'Call Triggered';

  // 6. Update or create ChatLog atomically
  chatLog = await ChatLogModel.findOneAndUpdate(
    chatLog?._id ? { _id: chatLog._id } : { senderPsid: sessionId },
    {
      $setOnInsert: {
        senderPsid: sessionId,
        platform: 'messenger',
        chatType: 'SMM',
        chatStatus: callTriggered ? 'completed' : 'ongoing',
        agentEnabled: true,
        chatOutcome: callTriggered ? 'Call Triggered' : 'ongoing',
      },
      $push: { messages: { $each: updatedTurns } },
      $set: {
        conversationStage: nextStage as any,
        ...(callTriggered ? { chatOutcome: 'Call Triggered' } : {}),
        updatedAt: now,
      },
    },
    { upsert: true, returnDocument: 'after', sort: { updatedAt: -1 } }
  );

  return {
    sessionId,
    platform: platform || 'messenger',
    reply: splitReplies.join('\n\n'),
    replies: splitReplies,
    stage: nextStage,
    chatLogId: chatLog!._id.toString(),
    channel: 'smm',
    callTriggered,
  };
}
