/**
 * Types for the Alex LangGraph Chat Agent
 */

export interface ChatAgentOptions {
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
}

export interface ChatAgentResponse {
  reply: string;
  replies?: string[];
  sessionId: string;
  platform?: string;
  channel?: 'live' | 'smm';
  stage?: string;
  chatLogId?: string;
  callTriggered?: boolean;
}
