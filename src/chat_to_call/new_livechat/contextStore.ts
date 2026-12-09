import { AsyncLocalStorage } from 'async_hooks';
import type { FlowTraceEntry } from './flowTrace';
import type { BrandKey } from '@/lib/brands';

export interface NewLiveChatSessionStore {
  sessionId: string;
  /** Brand of the chat (ChatLog.brand). Decides persona, prompts and which tools exist. */
  brand?: BrandKey;
  platform?: 'web';
  chatType?: 'Live';
  channel?: 'live';
  latestUserMessage?: string;
  clientIp?: string;
  immediateCallConsent?: boolean;
  advisorName?: string;
  llmExtractedAuthorName?: string | null;
  dryRunDisableExternalCalls?: boolean;
  /** Filled in during the turn by the evaluator and state block; saved as one ChatLog.stageTrace entry. */
  turnTrace?: Partial<FlowTraceEntry>;
}

export const activeNewLiveChatSessionStore = new AsyncLocalStorage<NewLiveChatSessionStore>();
