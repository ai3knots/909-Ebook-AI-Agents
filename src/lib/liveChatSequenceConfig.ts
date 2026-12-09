import { DEFAULT_MAX_SILENCE_CHECKINS, SILENCE_CHECKINS_UPPER_LIMIT } from './liveChatCheckInRules';

export interface StaticSequenceStepConfig {
  enabled: boolean;
  delaySeconds: number;
  text: string;
  options: string[];
}

export interface LiveChatSequenceConfig {
  firstMessage: StaticSequenceStepConfig;
  secondMessage: StaticSequenceStepConfig;
  thirdMessage: StaticSequenceStepConfig;
  interactedDelaySeconds: number;
  postInteractionInactivitySeconds: number;
  postInteractionCheckInText: string;
  maxSilenceCheckIns: number;
}

export const DEFAULT_LIVE_CHAT_SEQUENCE_CONFIG: LiveChatSequenceConfig = {
  // Studio opening: two short bubbles, then one nudge if the visitor stays silent.
  // Message 2 goes out 6s after message 1 and Message 3 30s after Message 2. All three wait
  // while the visitor is typing and are skipped once the visitor has replied.
  firstMessage: {
    enabled: true,
    delaySeconds: 0,
    text: 'Hi, this is {advisorName}, Sr. Publishing Consultant, here to assist you. How are you doing today?',
    options: [],
  },
  secondMessage: {
    enabled: true,
    delaySeconds: 6,
    text: 'Are you looking to get your book published?',
    options: [],
  },
  thirdMessage: {
    enabled: true,
    delaySeconds: 30,
    text: 'Are you still there? Happy to answer any question about your book.',
    options: [],
  },
  interactedDelaySeconds: 20,
  postInteractionInactivitySeconds: 30,
  postInteractionCheckInText: 'Still with me? Feel free to ask me anything about your book.',
  maxSilenceCheckIns: DEFAULT_MAX_SILENCE_CHECKINS,
};

function parseOptionalNumber(val: unknown): number {
  if (typeof val === 'number') return val;
  if (val === '' || val === null || val === undefined) return NaN;
  return Number(val);
}

function clampSeconds(val: unknown, fallback: number, min: number, max: number): number {
  const num = parseOptionalNumber(val);
  if (Number.isNaN(num)) return fallback;
  return Math.min(Math.max(num, min), max);
}

function normalizeStep(
  raw: Partial<StaticSequenceStepConfig> | undefined | null,
  defaults: StaticSequenceStepConfig
): StaticSequenceStepConfig {
  const safeRaw = raw && typeof raw === 'object' ? raw : {};
  const enabled = typeof safeRaw.enabled === 'boolean' ? safeRaw.enabled : defaults.enabled;
  const delaySeconds = clampSeconds(safeRaw.delaySeconds, defaults.delaySeconds, 0, 600);
  const text =
    typeof safeRaw.text === 'string' && safeRaw.text.trim().length > 0
      ? safeRaw.text.trim()
      : defaults.text;
  const options = Array.isArray(safeRaw.options)
    ? safeRaw.options.map((o) => String(o).trim()).filter(Boolean)
    : [...defaults.options];

  return {
    enabled,
    delaySeconds,
    text,
    options,
  };
}

export function normalizeLiveChatSequenceConfig(
  raw?: Partial<LiveChatSequenceConfig> | null,
  fallbackInteractedDelay?: number
): LiveChatSequenceConfig {
  const safeRaw = raw && typeof raw === 'object' ? raw : {};
  const defaultInteracted =
    typeof fallbackInteractedDelay === 'number' && !Number.isNaN(fallbackInteractedDelay)
      ? clampSeconds(fallbackInteractedDelay, DEFAULT_LIVE_CHAT_SEQUENCE_CONFIG.interactedDelaySeconds, 0, 120)
      : DEFAULT_LIVE_CHAT_SEQUENCE_CONFIG.interactedDelaySeconds;

  const interactedDelaySeconds = clampSeconds(
    typeof safeRaw.interactedDelaySeconds === 'number'
      ? safeRaw.interactedDelaySeconds
      : Number(safeRaw.interactedDelaySeconds),
    defaultInteracted,
    0,
    120
  );

  const postInteractionInactivitySeconds = clampSeconds(
    typeof safeRaw.postInteractionInactivitySeconds === 'number'
      ? safeRaw.postInteractionInactivitySeconds
      : Number(safeRaw.postInteractionInactivitySeconds),
    DEFAULT_LIVE_CHAT_SEQUENCE_CONFIG.postInteractionInactivitySeconds,
    15,
    600
  );

  const postInteractionCheckInText =
    typeof safeRaw.postInteractionCheckInText === 'string' &&
    safeRaw.postInteractionCheckInText.trim().length > 0
      ? safeRaw.postInteractionCheckInText.trim()
      : DEFAULT_LIVE_CHAT_SEQUENCE_CONFIG.postInteractionCheckInText;

  const maxSilenceCheckIns = Math.round(
    clampSeconds(safeRaw.maxSilenceCheckIns, DEFAULT_MAX_SILENCE_CHECKINS, 0, SILENCE_CHECKINS_UPPER_LIMIT)
  );

  return {
    maxSilenceCheckIns,
    firstMessage: normalizeStep(safeRaw.firstMessage, DEFAULT_LIVE_CHAT_SEQUENCE_CONFIG.firstMessage),
    secondMessage: normalizeStep(safeRaw.secondMessage, DEFAULT_LIVE_CHAT_SEQUENCE_CONFIG.secondMessage),
    thirdMessage: normalizeStep(safeRaw.thirdMessage, DEFAULT_LIVE_CHAT_SEQUENCE_CONFIG.thirdMessage),
    interactedDelaySeconds,
    postInteractionInactivitySeconds,
    postInteractionCheckInText,
  };
}

export function formatSequenceMessageText(template: string, advisorName?: string): string {
  const resolvedName = (advisorName || '').trim() || 'Alex';
  return (template || '').replace(/\{advisorName\}/gi, resolvedName);
}
