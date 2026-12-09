import type { ContactTiming } from './judgeContactTiming';

/** Words a real "no / later / keep it here" carries. "amazon only", "next" or "okay" have none. */
const REFUSAL_CUE_REGEX =
  /\b(no|nope|not|never|later|rather|prefer|without|skip|busy|hold|first|chat|privacy|security|scam|uncomfortable|refuse|nah|nahi|nahin)\b|n['’]t\b|\b(?:dont|cant|wont)\b/i;

/** Drops "declines" the model read into ordinary answers, so Alex never claims the author said no. */
export function keepRealDeclines(timing: ContactTiming, latestVisitorText: string): ContactTiming {
  return {
    ...timing,
    declineMessages: timing.declineMessages.filter((m) => REFUSAL_CUE_REGEX.test(m)),
    latestMessageDeclines: timing.latestMessageDeclines && REFUSAL_CUE_REGEX.test(latestVisitorText),
  };
}
