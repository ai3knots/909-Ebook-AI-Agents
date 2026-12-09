import { executeLiveChatAgent } from './live';
import { executeSmmChatAgent } from './smm';

export { executeLiveChatAgent } from './live';
export { executeSmmChatAgent } from './smm';
export { liveChatGraph } from './live/graph';
export { smmChatGraph } from './smm/graph';
export type { LiveChatAgentOptions, LiveChatAgentResponse } from './live';
export type { SmmChatAgentOptions, SmmChatAgentResponse } from './smm';

// Empirical Data-Driven New Live Chat Exports
export { executeNewLiveChatAgent, newLiveChatGraph } from './new_livechat';
export type { NewLiveChatAgentOptions, NewLiveChatAgentResponse } from './new_livechat';

export type ChatToCallAgentOptions = {
  sessionId: string;
  userMessage: string;
  platform?: 'web' | 'messenger' | 'instagram';
  chatType?: 'SMM' | 'Live';
  channel?: 'live' | 'smm';
  attachments?: { type?: string; url?: string; [key: string]: any }[];
  imageUrl?: string;
  skipPersistUserMessage?: boolean;
  userProfile?: {
    firstName?: string;
    lastName?: string;
    profilePic?: string;
  };
};

export type ChatToCallAgentResponse = {
  reply: string;
  replies?: string[];
  sessionId: string;
  platform?: string;
  channel?: 'live' | 'smm';
  stage?: string;
  chatLogId?: string;
  callTriggered?: boolean;
};

/**
 * High-level unified dispatcher for Chat-to-Call.
 * Automatically delegates to dedicated Live Chat Agent (Website/PPC)
 * or dedicated SMM Agent (Meta Messenger/Instagram).
 */
export async function executeChatToCallAgent(options: ChatToCallAgentOptions): Promise<ChatToCallAgentResponse> {
  const isLive =
    options.channel === 'live' ||
    options.platform === 'web' ||
    options.chatType === 'Live';

  if (isLive) {
    const res = await executeLiveChatAgent({
      ...options,
      platform: 'web',
      chatType: 'Live',
      channel: 'live',
    });
    return {
      ...res,
      platform: 'web',
      channel: 'live',
    };
  }

  const res = await executeSmmChatAgent({
    ...options,
    platform: options.platform || 'messenger',
    chatType: 'SMM',
    channel: 'smm',
  });
  return {
    ...res,
    platform: options.platform || 'messenger',
    channel: 'smm',
  };
}
