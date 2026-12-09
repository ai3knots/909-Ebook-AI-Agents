/**
 * PPC origin classification for website leads (dependency-free, shared by client + server).
 *
 * The PPC website shows either Alex (AI widget) or the human 360Cloud LiveChat, decided by the
 * Widget Controller. A website lead is stamped with whichever widget was live when it arrived:
 *  - human_ppc: a human widget was live → our AI voice agent calls the lead.
 *  - bot_ppc:   Alex was live → tagged only; Alex's own chat-to-call handles calling.
 *  - unknown:   website lead captured before tracking existed (never guessed).
 */
import { isValidWidgetMode, type WidgetMode } from '@/lib/widgetControllerConfig';

export type PpcOrigin = 'human_ppc' | 'bot_ppc' | 'unknown';

export interface PpcOriginMeta {
  key: PpcOrigin;
  label: string;
  badgeClass: string;
}

export const PPC_ORIGIN_META: Record<PpcOrigin, PpcOriginMeta> = {
  human_ppc: {
    key: 'human_ppc',
    label: 'Human PPC',
    badgeClass: 'text-violet-700 bg-violet-50 border-violet-200/80',
  },
  bot_ppc: {
    key: 'bot_ppc',
    label: 'Bot PPC',
    badgeClass: 'text-sky-700 bg-sky-50 border-sky-200/80',
  },
  unknown: {
    key: 'unknown',
    label: 'PPC (untracked)',
    badgeClass: 'text-slate-600 bg-slate-100 border-slate-200/80',
  },
};

export const PPC_FILTER_OPTIONS = [
  { key: 'all', label: 'All PPC' },
  { key: 'human_ppc', label: PPC_ORIGIN_META.human_ppc.label },
  { key: 'bot_ppc', label: PPC_ORIGIN_META.bot_ppc.label },
] as const;

/** Trigger source recorded on calls placed by the PPC policy and the sign-up recovery sweep. */
export const HUMAN_PPC_TRIGGER = 'human_ppc_auto_call';
export const SIGNUP_RECOVERY_TRIGGER = 'signup_recovery';

export function isPpcOrigin(value: unknown): value is PpcOrigin {
  return value === 'human_ppc' || value === 'bot_ppc' || value === 'unknown';
}

/**
 * Reads the widget mode the page actually loaded (sent by the form), ignoring anything invalid.
 */
export function parseClientWidgetMode(value: unknown): WidgetMode | null {
  const raw = typeof value === 'string' ? value.trim().toLowerCase() : value;
  return isValidWidgetMode(raw) ? raw : null;
}

/** Maps the live widget mode to a PPC origin. */
export function ppcOriginFromWidgetMode(mode: WidgetMode): PpcOrigin {
  return mode === 'human' ? 'human_ppc' : 'bot_ppc';
}

/** Only Human PPC leads get an AI call from this policy. */
export function shouldAutoCallForPpc(origin?: string | null): boolean {
  return origin === 'human_ppc';
}

export function getPpcOriginMeta(origin?: string | null): PpcOriginMeta | null {
  return isPpcOrigin(origin) ? PPC_ORIGIN_META[origin] : null;
}
