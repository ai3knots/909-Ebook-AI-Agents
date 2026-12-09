import connectDB from '@/lib/mongodb';
import ChatLogModel, { IChatLog, IChatMessage } from '@/models/ChatLog';
import LeadModel from '@/models/Lead';
import { liveChatGraph } from './graph';
import { HumanMessage, AIMessage, BaseMessage } from '@langchain/core/messages';
import { activeChatSessionStore } from './contextStore';
import { isRedundantFarewell } from '@/lib/farewellGuard';
import type { ChatAgentOptions, ChatAgentResponse } from '@/types/agent';

export type LiveChatAgentOptions = ChatAgentOptions & {
  channel?: 'live';
};

export type LiveChatAgentResponse = ChatAgentResponse & {
  channel: 'live';
  callTriggered?: boolean;
};

/**
 * Executes the dedicated Website Live Chat LangGraph agent
 */
export async function executeLiveChatAgent({
  sessionId,
  userMessage,
  attachments = [],
  imageUrl,
  platform = 'web',
  chatType = 'Live',
  skipPersistUserMessage = false,
}: LiveChatAgentOptions): Promise<LiveChatAgentResponse> {
  await connectDB();

  // 1. Fetch past conversation history from MongoDB ChatLog
  let chatLog = await ChatLogModel.findOne({
    senderPsid: sessionId,
  }).sort({ updatedAt: -1 });

  // No STOP / unsubscribe shortcut on the website live chat (see new_livechat/index.ts).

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

  // 3. Execute dedicated Live Chat graph inside context store
  const executionContext = {
    sessionId,
    channel: 'live' as const,
    platform: 'web' as const,
    chatType: 'Live' as const,
  };

  const finalState = await activeChatSessionStore.run(executionContext, async () => {
    return liveChatGraph.invoke({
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

  // Redundant farewell guard
  if (isRedundantFarewell(rawReply, existingTurns)) {
    rawReply = "I'm right here whenever you're ready to proceed with your book!";
  }

  // Split multiple bubble paragraphs cleanly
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
        platform: 'web',
        chatType: 'Live',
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
    platform: 'web',
    reply: splitReplies.join('\n\n'),
    replies: splitReplies,
    stage: nextStage,
    chatLogId: chatLog!._id.toString(),
    channel: 'live',
    callTriggered,
  };
}
