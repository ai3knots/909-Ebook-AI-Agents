/**
 * Follow-up steps of the live chat widget: the nudges sent while the visitor has not replied yet
 * (pre-interaction) and the ones sent when a visitor who did reply goes quiet (post-interaction).
 * Pure and dependency-free: shared by the widget, the API and the settings screen.
 */

export type FollowUpKind = 'message' | 'contact_ask';
export type FollowUpList = 'pre' | 'post';

export interface FollowUpStep {
  /** Stable id: the server caps and dedupes by it, so editing the text never resets the count. */
  id: string;
  enabled: boolean;
  /** Seconds after the previous bubble (or, for the first post step, after the chat went quiet). */
  delaySeconds: number;
  text: string;
  options: string[];
  /** contact_ask steps are skipped once the visitor's phone or email is on file. */
  kind: FollowUpKind;
}

export const MAX_FOLLOW_UP_STEPS = 6;
export const MAX_FOLLOW_UP_TEXT_LENGTH = 300;
export const MAX_FOLLOW_UP_DELAY_SECONDS = 600;
/** The first post-interaction step never fires sooner than this after the chat goes quiet. */
export const MIN_POST_SILENCE_SECONDS = 5;

const CONTACT_ASK_TEXT =
  'It looks like you are multitasking. Can I have your email and phone number so we can get connected?';

export const DEFAULT_PRE_INTERACTION_STEPS: FollowUpStep[] = [
  { id: 'pre_publish', enabled: true, delaySeconds: 6, text: 'Are you looking to get your book published?', options: [], kind: 'message' },
  { id: 'pre_connected', enabled: true, delaySeconds: 10, text: 'Are we connected?', options: [], kind: 'message' },
  { id: 'pre_contact', enabled: true, delaySeconds: 20, text: CONTACT_ASK_TEXT, options: [], kind: 'contact_ask' },
];

export const DEFAULT_POST_INTERACTION_STEPS: FollowUpStep[] = [
  { id: 'post_connected', enabled: true, delaySeconds: 20, text: 'Are we connected?', options: [], kind: 'message' },
  { id: 'post_contact', enabled: true, delaySeconds: 20, text: CONTACT_ASK_TEXT, options: [], kind: 'contact_ask' },
];

export function newFollowUpStepId(list: FollowUpList): string {
  return `${list}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

function clampNumber(val: unknown, fallback: number, min: number, max: number): number {
  const num = typeof val === 'number' ? val : val === '' || val == null ? NaN : Number(val);
  if (Number.isNaN(num)) return fallback;
  return Math.min(Math.max(Math.round(num), min), max);
}

function normalizeStep(raw: unknown, list: FollowUpList, index: number, usedIds: Set<string>): FollowUpStep | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Partial<FollowUpStep>;
  const text = typeof r.text === 'string' ? r.text.trim().slice(0, MAX_FOLLOW_UP_TEXT_LENGTH) : '';
  if (!text) return null;

  let id = typeof r.id === 'string' && r.id.trim() ? r.id.trim() : `${list}_${index + 1}`;
  if (usedIds.has(id)) id = `${id}_${index + 1}`;
  usedIds.add(id);

  const minDelay = list === 'post' && index === 0 ? MIN_POST_SILENCE_SECONDS : 0;
  return {
    id,
    enabled: typeof r.enabled === 'boolean' ? r.enabled : true,
    delaySeconds: clampNumber(r.delaySeconds, 10, minDelay, MAX_FOLLOW_UP_DELAY_SECONDS),
    text,
    options: Array.isArray(r.options) ? r.options.map((o) => String(o).trim()).filter(Boolean) : [],
    kind: r.kind === 'contact_ask' ? 'contact_ask' : 'message',
  };
}

/** Cleans a saved or edited list: drops empty steps, caps the count, clamps delays, unique ids. */
export function normalizeFollowUpSteps(raw: unknown, list: FollowUpList): FollowUpStep[] {
  if (!Array.isArray(raw)) return [];
  const usedIds = new Set<string>();
  const steps: FollowUpStep[] = [];
  for (const item of raw) {
    if (steps.length >= MAX_FOLLOW_UP_STEPS) break;
    const step = normalizeStep(item, list, steps.length, usedIds);
    if (step) steps.push(step);
  }
  return steps;
}

/** Old shape: secondMessage + thirdMessage (pre) and one check-in text (post). */
export function migrateLegacyPreSteps(raw: Record<string, unknown>): FollowUpStep[] | null {
  const legacy = [raw.secondMessage, raw.thirdMessage].filter((s) => s && typeof s === 'object');
  if (legacy.length === 0) return null;
  return normalizeFollowUpSteps(
    legacy.map((s, i) => ({ ...(s as object), id: `pre_legacy_${i + 2}`, kind: 'message' })),
    'pre'
  );
}

export function migrateLegacyPostSteps(raw: Record<string, unknown>): FollowUpStep[] | null {
  const text = typeof raw.postInteractionCheckInText === 'string' ? raw.postInteractionCheckInText.trim() : '';
  if (!text) return null;
  return normalizeFollowUpSteps(
    [{ id: 'post_legacy_1', text, delaySeconds: raw.postInteractionInactivitySeconds ?? 30, kind: 'message' }],
    'post'
  );
}

export function enabledSteps(steps: FollowUpStep[]): FollowUpStep[] {
  return steps.filter((s) => s.enabled && s.text.trim());
}

/** Cumulative send times for a preview ("0s, 6s, 16s, 36s"). */
export function cumulativeStepTimes(steps: FollowUpStep[], startAt = 0): number[] {
  let t = startAt;
  return enabledSteps(steps).map((s) => (t += s.delaySeconds));
}

/** mid stored on a follow-up message: the server caps and dedupes by it. */
export function followUpMessageId(list: FollowUpList, stepId: string, isSeriesStart: boolean): string {
  return `fu_${list}${isSeriesStart ? '_start' : ''}_${stepId}_${Date.now()}`;
}
