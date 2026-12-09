/**
 * Opt-Out / STOP Detection & Canonical Messaging
 * 
 * Complies with Meta Messenger policies, SMS regulations, and TCPA standards.
 * Intercepts explicit stop/unsubscribe requests, cancels all pending AI turns,
 * and sets agentEnabled = false and followUpRequired = false.
 */

export const CANONICAL_OPT_OUT_REPLY =
  "You have been unsubscribed and will not receive any further messages from us. If you ever need assistance in the future, feel free to reach back out. Wishing you all the best!";

export const CANONICAL_ACCIDENTAL_CLICK_REPLY =
  "I completely understand and apologize for the frustration with the ad! Thanks for letting us know, and have a wonderful day.";

/**
 * Checks whether an incoming message is an accidental ad click, complaint about forced ad chat,
 * mistaken click, or an explicit statement of zero interest / wrong click.
 */
export function isAccidentalClickOrNoInterest(text: string): boolean {
  if (!text) return false;
  const clean = text.trim().toLowerCase();

  // 1. Accidental ad interaction / Reel ad complaint
  if (
    /\b(trying to (delete|close|remove|exit|hide|dismiss)|tried to (delete|close|remove|exit|hide)|hit the (x|close|back) button|ad (was|is) playing on (a|my) reel|reel that i was watching|video.*ad.*(bottom|screen)|sets it up so we can'?t.*delete|forces? (me|us) into.*messenger|forced.*chat)\b/i.test(
      clean
    )
  ) {
    return true;
  }

  // 2. Explicit zero interest / angry rejection of pitch / complaint about AI
  if (
    /\b(have no interest( whatsoever)?|zero interest|not interested( at all| whatsoever)?|in closing i have no interest|stop asking.*book|fix your ai|terrible customer service|didn'?t want to visit|unwanted.*(message|chat|ad))\b/i.test(
      clean
    )
  ) {
    return true;
  }

  // 3. Mistaken click / accident
  if (
    /\b(clicked (by mistake|accidentally|by accident)|typed (this )?by accident|wrong (click|page|number|person)|was a mistake|accidentally (clicked|tapped|opened)|opened by accident|sorry.*by accident)\b/i.test(
      clean
    )
  ) {
    return true;
  }

  return false;
}

/**
 * Checks whether an incoming message is an explicit request to stop receiving messages,
 * unsubscribe, or cancel further contact.
 */
export function isOptOutOrStopMessage(text: string): boolean {
  if (!text) return false;

  // Trim and strip trailing punctuation (. ! ? , ; :)
  const clean = text.trim().replace(/[.!?,;:]+$/g, '').trim().toLowerCase();

  // 1. Exact command matches (with optional 'please' / 'now')
  if (
    /^(please\s+)?(stop|stopall|unsubscribe|cancel|end|quit|optout|opt-out|halt)(\s+please|\s+now)?$/i.test(
      clean
    )
  ) {
    return true;
  }

  // 2. Clear opt-out phrases
  if (
    /\b(stop (messaging|texting|calling|sending|contacting|messages|receiving|it|this)|do not (message|text|contact|call|send)|don'?t (message|text|contact|call|send)|leave me alone|remove me|take me off|take off your list|unsubscribe( me)?|want to stop receiving|never contact me|quit messaging|no more messages|no more texts|cancel my subscription)\b/i.test(
      clean
    )
  ) {
    return true;
  }

  return false;
}
