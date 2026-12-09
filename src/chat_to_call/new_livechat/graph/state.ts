import { createGeminiModel, DEFAULT_GEMINI_MODEL } from '@/lib/ai/gemini';
import { Annotation, MessagesAnnotation } from '@langchain/langgraph';
import { BaseMessage } from '@langchain/core/messages';
import { getToolsForBrand } from '../tools';
import { getBrand, type BrandConfig } from '@/lib/brands';
import type { LiveChatServiceTrack } from './ghostwritingHelpers';
import type { ContactTiming } from './contactTiming/judgeContactTiming';
import { EMPTY_KNOWN_FACTS, mergeKnownFacts, type KnownFacts } from './knownFacts';

export type { LiveChatServiceTrack };

export type LiveChatVisitorIntent =
  | 'NORMAL_CONVERSATION'
  | 'ASKING_IF_BOT_OR_AI'
  | 'DEPARTING_OR_BUSY_WITHOUT_CONTACT'
  | 'DEPARTING_FOLLOWUP_WITHOUT_CONTACT'
  | 'DEPARTING_AFTER_GIVING_CONTACT';

// Define Custom State for New Live Chat
export const NewLiveChatAgentState = Annotation.Root({
  ...MessagesAnnotation.spec,
  conversationStage: Annotation<string>({
    reducer: (x, y) => y ?? x,
    default: () => 'DISCOVERY_PACING',
  }),
  immediateCallConsent: Annotation<boolean>({
    reducer: (x, y) => y ?? x,
    default: () => false,
  }),
  visitorIntent: Annotation<LiveChatVisitorIntent>({
    reducer: (x, y) => y ?? x,
    default: () => 'NORMAL_CONVERSATION',
  }),
  llmExtractedAuthorName: Annotation<string | null>({
    reducer: (x, y) => y ?? x,
    default: () => null,
  }),
  serviceTrack: Annotation<LiveChatServiceTrack | null>({
    reducer: (x, y) => y ?? x,
    default: () => null,
  }),
  isIdeaOrEarlyDraft: Annotation<boolean>({
    reducer: (x, y) => y ?? x,
    default: () => false,
  }),
  isExplicitGhostwritingRequest: Annotation<boolean>({
    reducer: (x, y) => y ?? x,
    default: () => false,
  }),
  recommendedGhostwritingTier: Annotation<'amazon' | 'nationwide' | 'global' | null>({
    reducer: (x, y) => y ?? x,
    default: () => null,
  }),
  visitorAskingPlanDetails: Annotation<boolean>({
    reducer: (x, y) => y ?? x,
    default: () => false,
  }),
  visitorWantsInfoBeforeContact: Annotation<boolean>({
    reducer: (x, y) => y ?? x,
    default: () => false,
  }),
  /** LLM judgement of the contact / call ask (declines, good moment to ask again). Refreshed every turn. */
  contactTiming: Annotation<ContactTiming | null>({
    reducer: (x, y) => (y === undefined ? x : y),
    default: () => null,
  }),
  /** True once the visitor has said (in any wording) what the book is about, e.g. "my journey" = memoir. */
  bookTopicKnown: Annotation<boolean>({
    reducer: (x, y) => x || Boolean(y),
    default: () => false,
  }),
  /** Facts the visitor already gave (LLM-judged), so Alex never re-asks them. See knownFacts.ts. */
  knownFacts: Annotation<KnownFacts>({
    reducer: (x, y) => mergeKnownFacts(x, y),
    default: () => ({ ...EMPTY_KNOWN_FACTS }),
  }),
});

/** Live chat model with the tools the brand allows (default brand when none is given). */
export function createNewLiveChatModel(modelName = DEFAULT_GEMINI_MODEL, brand: BrandConfig = getBrand()) {
  return createGeminiModel({ model: modelName, temperature: 0.65 }).bindTools(getToolsForBrand(brand));
}

export function extractMessageText(msg: BaseMessage | undefined): string {
  if (!msg) return '';
  if (typeof msg.content === 'string') return msg.content;
  if (Array.isArray(msg.content)) {
    return msg.content
      .map((part: any) => (typeof part === 'string' ? part : part?.text || ''))
      .join(' ');
  }
  return '';
}

