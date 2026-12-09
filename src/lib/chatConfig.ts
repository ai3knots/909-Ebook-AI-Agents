export const CHAT_DELAY_CONFIG_KEY = 'chat_delay_config';
export const DEFAULT_DELAY_SECONDS = 30;
export const DEFAULT_DELAY_ENABLED = true;
export const DEFAULT_LIVE_DELAY_SECONDS = 20;
export const DEFAULT_SMM_DELAY_SECONDS = 30;

export interface ChatDelayConfig {
  success: boolean;
  delayEnabled: boolean;
  delaySeconds: number;
  silentReadingSeconds: number;
  typingSeconds: number;
  channel?: 'live' | 'smm';
  error?: string;
}

/**
 * Calculates the split between silent reading pause (seen, no typing)
 * and typing indicator dots (Emma typing).
 * Standard ratio is ~73% silent pause, ~27% typing.
 */
export function calculatePhaseSplit(totalSeconds: number): { silentSeconds: number; typingSeconds: number } {
  if (totalSeconds <= 0) return { silentSeconds: 0, typingSeconds: 0 };
  if (totalSeconds <= 5) return { silentSeconds: Math.max(0, totalSeconds - 2), typingSeconds: Math.min(2, totalSeconds) };
  
  const silentSeconds = Math.round(totalSeconds * 0.73);
  const typingSeconds = Math.max(1, totalSeconds - silentSeconds);
  return { silentSeconds, typingSeconds };
}
