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
  firstMessage: {
    enabled: true,
    delaySeconds: 0,
    text: 'Hi, this is {advisorName}, here to answer every query about your book! Are you a published author or a first-time author?',
    options: ['Published Author', 'First-Time Author'],
  },
  secondMessage: {
    enabled: true,
    delaySeconds: 40,
    text: 'Are we connected?',
    options: [],
  },
  thirdMessage: {
    enabled: true,
    delaySeconds: 4,
    text: 'It seems like you are multi tasking, Would you rather like to schedule a call, or speak over the phone right now?',
    options: ['Schedule a Call', 'Speak Over the Phone Now'],
  },
  interactedDelaySeconds: 20,
  postInteractionInactivitySeconds: 120,
  postInteractionCheckInText:
    "No rush at all. If it's easier, I can give you a quick call and explain everything in 2 minutes. What's the best number to reach you?",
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
