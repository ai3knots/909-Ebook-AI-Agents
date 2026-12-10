/**
 * Universal Live Chat & Chat-to-Call Advisor Configuration.
 *
 * Pure, dependency-free module safe to import in Client Components, Server Components,
 * Server Actions, API Routes, AI Prompts, and LangGraph Tools.
 *
 * To rename the Live Chat advisor or change defaults (avatar, titles, fallback voice agent),
 * update LIVE_CHAT_ADVISOR here — every Live Chat, Chat-to-Call, and Widget consumer
 * inherits from this single source of truth.
 */
export const LIVE_CHAT_ADVISOR = {
  persona: 'alex',
  name: 'Michael',
  initial: 'M',
  roleTitle: 'Author Relations Consultant',
  seniorTitle: 'Senior Publishing Consultant',
  companyName: 'Marketing And Publishing Studio LLC',
  companyShortName: 'MPS',
  avatarUrl:
    'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=150&h=150&q=80',
  widgetAvatarSrc: '/advisors/michael.jpg',
  defaultVoiceAgentId: 'agent_9201m6etyhateftsc4kg2x438nwf',
  defaultVoiceAgentName: 'Alex - Live Chat',
  defaultOutboundPhoneId: 'phnum_1101m5f2y5njf0699jxvvvmfgww4',
  defaultOutboundPhone: '+1 972 430 9144',
} as const;

export type LiveChatAdvisorPersona = typeof LIVE_CHAT_ADVISOR.persona;

const LEGACY_RETIRED_ADVISOR_PATTERN = /^(emma|jassica|jessica)$/i;

/**
 * Returns true if a stored advisor name/persona belongs to a retired Live Chat persona
 * so legacy MongoDB records automatically upgrade to LIVE_CHAT_ADVISOR.name.
 */
export function isLegacyLiveChatAdvisorName(value?: string | null): boolean {
  if (!value || typeof value !== 'string') return false;
  return LEGACY_RETIRED_ADVISOR_PATTERN.test(value.trim());
}

/**
 * Resolves the active Live Chat advisor display name, normalizing empty or retired
 * legacy values to LIVE_CHAT_ADVISOR.name.
 */
export function resolveLiveChatAdvisorName(value?: string | null): string {
  const cleaned = typeof value === 'string' ? value.trim() : '';
  if (!cleaned || isLegacyLiveChatAdvisorName(cleaned)) {
    return LIVE_CHAT_ADVISOR.name;
  }
  return cleaned;
}

/**
 * Resolves the active Live Chat voice agent display name, normalizing empty or retired
 * legacy fallback labels to LIVE_CHAT_ADVISOR.defaultVoiceAgentName.
 */
export function resolveLiveChatVoiceAgentName(value?: string | null): string {
  const cleaned = typeof value === 'string' ? value.trim() : '';
  if (!cleaned || /\b(emma|jassica|jessica)\b/i.test(cleaned)) {
    return LIVE_CHAT_ADVISOR.defaultVoiceAgentName;
  }
  return cleaned;
}
