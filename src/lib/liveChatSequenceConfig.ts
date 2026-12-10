import { DEFAULT_MAX_SILENCE_CHECKINS, SILENCE_CHECKINS_UPPER_LIMIT } from './liveChatCheckInRules';
import {
  DEFAULT_POST_INTERACTION_STEPS,
  DEFAULT_PRE_INTERACTION_STEPS,
  FollowUpStep,
  MIN_POST_SILENCE_SECONDS,
  enabledSteps,
  migrateLegacyPostSteps,
  migrateLegacyPreSteps,
  normalizeFollowUpSteps,
} from './liveChatFollowUpSteps';

export type { FollowUpStep, FollowUpKind, FollowUpList } from './liveChatFollowUpSteps';

export interface StaticSequenceStepConfig {
  enabled: boolean;
  delaySeconds: number;
  text: string;
  options: string[];
}

export interface LiveChatSequenceConfig {
  /** Opening bubble, sent as soon as the chat opens. */
  firstMessage: StaticSequenceStepConfig;
  /** Sent one after another while the visitor has not replied; stops at the first reply. */
  preInteraction: FollowUpStep[];
  /** Sent when a visitor who replied goes quiet; restarts from step 1 after each reply. */
  postInteraction: FollowUpStep[];
  interactedDelaySeconds: number;
  /** Derived: delay of the first enabled post step. Kept for readers of the older field. */
  postInteractionInactivitySeconds: number;
  /** How many quiet spells per chat may start the post-interaction steps. 0 turns them off. */
  maxSilenceCheckIns: number;
}

export const DEFAULT_LIVE_CHAT_SEQUENCE_CONFIG: LiveChatSequenceConfig = {
  // Studio opening: greeting at once, then short nudges while the visitor stays silent. Every
  // follow-up waits while the visitor is typing and the pre steps stop once they reply.
  firstMessage: {
    enabled: true,
    delaySeconds: 0,
    text: 'Hi, this is {advisorName}, Sr. Publishing Consultant, here to assist you. How are you doing today?',
    options: [],
  },
  preInteraction: DEFAULT_PRE_INTERACTION_STEPS,
  postInteraction: DEFAULT_POST_INTERACTION_STEPS,
  interactedDelaySeconds: 20,
  postInteractionInactivitySeconds: DEFAULT_POST_INTERACTION_STEPS[0].delaySeconds,
  maxSilenceCheckIns: DEFAULT_MAX_SILENCE_CHECKINS,
};

function clampSeconds(val: unknown, fallback: number, min: number, max: number): number {
  const num = typeof val === 'number' ? val : val === '' || val == null ? NaN : Number(val);
  if (Number.isNaN(num)) return fallback;
  return Math.min(Math.max(num, min), max);
}

function normalizeFirstMessage(raw: unknown): StaticSequenceStepConfig {
  const defaults = DEFAULT_LIVE_CHAT_SEQUENCE_CONFIG.firstMessage;
  const r = raw && typeof raw === 'object' ? (raw as Partial<StaticSequenceStepConfig>) : {};
  return {
    enabled: typeof r.enabled === 'boolean' ? r.enabled : defaults.enabled,
    delaySeconds: clampSeconds(r.delaySeconds, defaults.delaySeconds, 0, 600),
    text: typeof r.text === 'string' && r.text.trim() ? r.text.trim() : defaults.text,
    options: Array.isArray(r.options) ? r.options.map((o) => String(o).trim()).filter(Boolean) : [...defaults.options],
  };
}

/** New lists win; an older saved config (second/third message, one check-in) is converted. */
function resolveSteps(raw: Record<string, unknown>, list: 'pre' | 'post'): FollowUpStep[] {
  const key = list === 'pre' ? 'preInteraction' : 'postInteraction';
  if (Array.isArray(raw[key])) return normalizeFollowUpSteps(raw[key], list);
  const legacy = list === 'pre' ? migrateLegacyPreSteps(raw) : migrateLegacyPostSteps(raw);
  if (legacy) return legacy;
  return normalizeFollowUpSteps(
    list === 'pre' ? DEFAULT_PRE_INTERACTION_STEPS : DEFAULT_POST_INTERACTION_STEPS,
    list
  );
}

export function normalizeLiveChatSequenceConfig(
  raw?: Partial<LiveChatSequenceConfig> | Record<string, unknown> | null,
  fallbackInteractedDelay?: number
): LiveChatSequenceConfig {
  const safeRaw: Record<string, unknown> = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const defaultInteracted =
    typeof fallbackInteractedDelay === 'number' && !Number.isNaN(fallbackInteractedDelay)
      ? clampSeconds(fallbackInteractedDelay, DEFAULT_LIVE_CHAT_SEQUENCE_CONFIG.interactedDelaySeconds, 0, 120)
      : DEFAULT_LIVE_CHAT_SEQUENCE_CONFIG.interactedDelaySeconds;

  const preInteraction = resolveSteps(safeRaw, 'pre');
  const postInteraction = resolveSteps(safeRaw, 'post');
  const firstPost = enabledSteps(postInteraction)[0];

  return {
    firstMessage: normalizeFirstMessage(safeRaw.firstMessage),
    preInteraction,
    postInteraction,
    interactedDelaySeconds: clampSeconds(safeRaw.interactedDelaySeconds, defaultInteracted, 0, 120),
    postInteractionInactivitySeconds: firstPost
      ? Math.max(firstPost.delaySeconds, MIN_POST_SILENCE_SECONDS)
      : DEFAULT_LIVE_CHAT_SEQUENCE_CONFIG.postInteractionInactivitySeconds,
    maxSilenceCheckIns: Math.round(
      clampSeconds(safeRaw.maxSilenceCheckIns, DEFAULT_MAX_SILENCE_CHECKINS, 0, SILENCE_CHECKINS_UPPER_LIMIT)
    ),
  };
}

export function formatSequenceMessageText(template: string, advisorName?: string): string {
  const resolvedName = (advisorName || '').trim() || 'Alex';
  return (template || '').replace(/\{advisorName\}/gi, resolvedName);
}
