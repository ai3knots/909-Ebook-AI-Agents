/**
 * Checks if a string contains exclusively 1 to 3 unicode emojis
 */
export function isPureEmojiText(text?: string | null): boolean {
  if (!text) return false;
  const trimmed = text.trim();
  if (trimmed.length > 12) return false;
  // Match standard emojis and modifiers
  const emojiRegex = /^(\p{Extended_Pictographic}|\u200d|\ufe0f|\s)+$/u;
  return emojiRegex.test(trimmed);
}

/**
 * Common closing tokens, sign-offs, acknowledgments, and conversational exit phrases.
 */
const CLOSING_PHRASE_REGEX =
  /^\s*(bye|by|goodbye|good\s*bye|bbye|bye\s*bye|cya|see\s*ya|see\s*you|see\s*u|talk\s*soon|talk\s*to\s*you\s*then|take\s*care|tc|ok|okay|k|thx|thanks|thank\s*you|thank\s*u|ty|sounds\s*good|sounds\s*great|perfect|awesome|cool|alright|great|sure|fine|yep|yes\s*bye|good\s*night|gn|have\s*a\s*(good|nice|great|wonderful)\s*(one|day)|(thank\s*you|thanks)?\s*(you\s*)?have\s*a\s*(nice|good|great|wonderful)\s*(day|one))\s*[.!?,😊👍👋🙏❤️✨]*\s*$/i;

/**
 * Words indicating genuine new intent, questions, or rescheduling requests.
 * If any of these are present, the message is NOT a pure closing.
 */
const SUBSTANTIVE_INTENT_REGEX =
  /\b(reschedule|change|different|wait|instead|what|when|how|why|where|who|which|price|cost|quote|email|send|call\s*me\s*at|actually|question|wondering|help|problem|cancel)\b|\?|[0-9]{7,15}/i;

/**
 * Phrases in agent messages that indicate Emma has ALREADY delivered her final confirmation or sign-off.
 */
const AGENT_SIGN_OFF_REGEX =
  /\b(have\s*a\s*(wonderful|great|good|nice|blessed)\s*day|look\s*forward\s*to\s*speaking|talk\s*to\s*you\s*(then|soon)|all\s*set|scheduled\s*your\s*call|wishing\s*you\s*all\s*the\s*best|speak\s*with\s*you\s*then|talk\s*soon|goodbye|bye)\b/i;

/**
 * Determines if an incoming user message is a redundant farewell/acknowledgment
 * after a consultation call has been scheduled or after Emma has already delivered her final goodbye.
 * 
 * When true, Emma should remain silent instead of generating repetitive "bye" ping-pong loops.
 */
export function isRedundantFarewell(
  userMessage?: string | null,
  chatLog?: any,
  attachments: any[] = []
): boolean {
  if (!chatLog || !Array.isArray(chatLog.messages) || chatLog.messages.length === 0) {
    return false;
  }

  const rawText = (userMessage || '').trim();

  // 1. Check if user input contains substantive questions, phone digits, or rescheduling intent
  if (SUBSTANTIVE_INTENT_REGEX.test(rawText)) {
    return false;
  }

  // 2. Check if the message is a sticker attachment
  const hasStickerAttachment =
    attachments.some((att) => att?.name === 'Sticker' || att?.url?.includes('sticker')) ||
    rawText === '[Sticker]';

  // 3. Check if the message is a pure closing token or pure emoji
  const isClosingToken = CLOSING_PHRASE_REGEX.test(rawText);
  const isEmojiOnly = isPureEmojiText(rawText);

  if (!isClosingToken && !isEmojiOnly && !hasStickerAttachment) {
    return false;
  }

  // 4. Verify whether a call has been scheduled OR Emma has already delivered her closing
  const isCallScheduled =
    chatLog.chatOutcome === 'Call Scheduled' ||
    chatLog.chatOutcome === 'Call Triggered' ||
    chatLog.chatOutcome === 'Booked Consultation';

  // Scan recent agent messages (last 3 agent turns) for a prior sign-off
  const agentTurns = chatLog.messages
    .filter((m: any) => m.role === 'agent')
    .slice(-3);

  const hasEmmaDeliveredSignOff = agentTurns.some((m: any) =>
    AGENT_SIGN_OFF_REGEX.test(m.content || '')
  );

  // If a call is scheduled and Emma has already confirmed or said goodbye once,
  // any follow-up "by", "bye", "thanks", "ok", or emoji from the author is redundant.
  if (isCallScheduled && (hasEmmaDeliveredSignOff || agentTurns.length >= 1)) {
    return true;
  }

  // If Emma has already given a final farewell in ANY conversation stage and user repeats "bye"
  if (hasEmmaDeliveredSignOff) {
    return true;
  }

  return false;
}
