import { getBrand, type BrandCapabilities, type BrandConfig } from '@/lib/brands';
import { activeNewLiveChatSessionStore } from './contextStore';

/**
 * Brand of the live chat turn being processed (set on the session store by executeNewLiveChatAgent).
 * Outside a turn (scripts, tests) this is the default brand.
 */
export function getSessionBrand(): BrandConfig {
  return getBrand(activeNewLiveChatSessionStore.getStore()?.brand);
}

/** True when this brand's chat only captures the lead and a human calls back (no AI calls). */
export function isLeadOnlySession(): boolean {
  return getSessionBrand().chat.mode === 'lead_only';
}

/**
 * Fixed lines that code (not the model) writes into replies. Call-first brands keep the
 * original wording byte-for-byte; lead-only brands promise a specialist's call-back instead of
 * offering to dial now.
 */
export interface SessionWording {
  /** Added when a price reply has no invitation to talk yet. */
  priceCallInvite: string;
  /** Next step after unasked prices were removed and the phone number is known. */
  phoneSavedNextStep: string;
  /** Reply when a repeated bot joke was stripped and nothing was left. */
  realPersonFallback: string;
}

const CALL_FIRST_WORDING: SessionWording = {
  priceCallInvite:
    'The exact figure depends on your setup, so I would love to go over it with you on a quick call. Would now work, or is there a better time?',
  phoneSavedNextStep:
    'Thank you, I have your number saved. Is now a good time for a quick call, or would another day and time suit you better?',
  realPersonFallback:
    "The easiest way to show you I'm a real consultant sitting right here at my desk is a quick phone call - drop your best phone number and email address and I can give you a call right now!",
};

const LEAD_ONLY_WORDING: SessionWording = {
  priceCallInvite:
    'The exact figure depends on your setup, so one of our publishing specialists will go over it with you on a quick call. What is the best number and time to reach you?',
  phoneSavedNextStep:
    'Thank you, I have your number saved. One of our publishing specialists will give you a call shortly - is there a time of day that works best for you?',
  realPersonFallback:
    "I'm a real consultant sitting right here at my desk. If you share your best phone number and email address, one of our publishing specialists will give you a call as well.",
};

export function getSessionWording(): SessionWording {
  return isLeadOnlySession() ? LEAD_ONLY_WORDING : CALL_FIRST_WORDING;
}

/** Same as getSessionWording, for code running outside the turn's session store. */
export function getSessionWordingFor(brand: unknown): SessionWording {
  return getBrand(brand).chat.mode === 'lead_only' ? LEAD_ONLY_WORDING : CALL_FIRST_WORDING;
}

/**
 * Hard stop for tools this brand does not allow (they are not bound for it either; this guards
 * against any path that still reaches them). Returns the tool result to send back, or null.
 */
export function refuseToolForBrand(capability: keyof BrandCapabilities, toolName: string): string | null {
  const brand = getSessionBrand();
  if (brand.capabilities[capability]) return null;
  console.warn(`🚫 [New Live Chat Tool] ${toolName} is disabled for brand ${brand.key}`);
  return JSON.stringify({
    success: false,
    disabled: true,
    message: `${toolName} is not available. Save the author's details with validate_and_save_lead and tell them a publishing specialist will give them a call.`,
  });
}
