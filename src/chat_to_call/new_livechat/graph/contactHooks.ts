import type { SessionStateAnalysis } from './sessionAnalyzer';
import { formatFriendlyFirstName } from './nameExtractor';
import { KEEP_IN_TOUCH_RULE, NO_CONTACT_ASK_RULE } from './contactTiming/afterDeclineDirective';

export function getSpecificPlanStandardPrice(planName: string | null): string {
  if (planName === 'Global Ghostwriting + Publishing Plan') return '$1,899';
  if (planName === 'Nationwide Ghostwriting + Publishing Plan') return '$1,499';
  if (planName === 'Ghostwriting + Amazon Publishing Plan') return '$1,099';
  if (planName === 'Global Publishing Plan') return '$1,799';
  if (planName === 'Nationwide Publishing Plan') return '$999';
  return '$699';
}

/**
 * Generates a dynamic, non-repetitive Contact / Scheduling Call-To-Action instruction
 * based on whether Book Q&A is complete, whether we know the author's name/email, and how many times we already asked!
 */
export function buildRotatedContactHookGuidance(
  s: SessionStateAnalysis,
  forceUnlock = false
): string {
  if (s.contactMove === 'ANSWER_ONLY') return NO_CONTACT_ASK_RULE;
  if (s.contactMove === 'KEEP_IN_TOUCH') return KEEP_IN_TOUCH_RULE;
  if (!forceUnlock && !s.contactHookUnlocked) {
    return 'LOCKED UNTIL BOOK Q&A IS COMPLETE — STRICT BAN: DO NOT ask for full name, email, phone number, or a call right now! Ask ONLY the Next Missing Book Question!';
  }

  const friendlyName = formatFriendlyFirstName(s.explicitAuthorName);
  if (s.hasPhone || s.leadCaptured) {
    return `Phone Number Already Captured: Thank ${friendlyName || 'the author'} for sharing their contact details! STRICT BAN: NEVER ask them to "share your number" again! Ask if they are free for a quick call right now, or what day, time, and time zone works best to connect.`;
  }

  // When email is ALREADY captured and phone is still missing, NEVER re-ask for email!
  if (s.hasEmail && !s.hasPhone) {
    if (s.userLeavingOrDeparting) {
      return `User Leaving / Wrap-Up Signal Detected: STRICT BAN ON ASKING FOR PHONE NUMBER. Wish them well and close smoothly: "Thank you! I've noted your email. Have a great time, and we'll follow up with you tomorrow. Have a wonderful day!"`;
    }

    const phoneOnlyFields = friendlyName
      ? `ONLY their best phone number (NEVER ask for email or full name again—you ALREADY have their email and know their name is ${friendlyName}!)`
      : s.contactAskTurnCount >= 2
        ? 'ONLY their best phone number (NEVER re-ask for email!)'
        : 'their full name and best phone number (NEVER re-ask for email—and NEVER guess their name from their email!)';

    return `Email Saved — Phone Hook: Thank them for the email, then invite them in your own words to a quick call and ask for the best phone number (Ask for ${phoneOnlyFields}). If you already asked for the number, do not press: take a different angle such as a convenient day, time and time zone.`;
  }

  const fieldsNeeded = friendlyName
    ? `ONLY their best email and phone number (STRICT BAN: NEVER ask for "full name" again—you ALREADY know their first name is ${friendlyName}; use their first name sparingly, NEVER on every turn!)`
    : 'their name, best email, and phone number';

  if (s.contactAskTurnCount === 0) {
    return `First Call Invite: in your own short words, tied to what they just told you, offer a quick call to guide them through the setup and options, check whether now suits them, and ask for ${fieldsNeeded}.`;
  }

  return `You already invited them ${s.contactAskTurnCount} time(s) and have no details yet. Answer what they said first. Only invite again if it fits naturally here, with a clearly different angle from your earlier invitations (for example a convenient day and time zone), asking for ${fieldsNeeded}. Never press.`;
}
