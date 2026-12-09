import { AsyncLocalStorage } from 'async_hooks';

export interface ChatSessionStore {
  sessionId: string;
  platform?: 'web' | 'messenger' | 'instagram';
  chatType?: 'SMM' | 'Live';
  channel?: 'live' | 'smm';
}

export const activeChatSessionStore = new AsyncLocalStorage<ChatSessionStore>();

