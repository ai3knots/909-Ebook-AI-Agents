import { BaseMessage } from '@langchain/core/messages';

const PHONE_REGEX = /(?:\+?1[\s.-]?)?\(?\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}/;
const EMAIL_REGEX = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/;

/** Extracts phone/email capture, refusal, call-status, attachment, and departure signals. */
export function analyzeContactAndCallSignals(
  messages: BaseMessage[],
  allHumanText: string,
  allAIText: string,
  lastHumanText: string,
  lastAIText: string,
  contextualContactRefusal: boolean
) {
  const lastHumanMsg = [...messages].reverse().find((m) => m._getType() === 'human');
  const lastTurnHasImageAttachment =
    Boolean(lastHumanMsg && Array.isArray(lastHumanMsg.content)) &&
    (lastHumanMsg!.content as any[]).some((part: any) => part?.type === 'image_url');
  const lastTurnHasDocAttachment = /\[Visitor attached (?:file|document|audio|video):/i.test(lastHumanText);

  const hasPhone = PHONE_REGEX.test(allHumanText);
  const hasEmail = EMAIL_REGEX.test(allHumanText);
  const lastTurnHasPhone = PHONE_REGEX.test(lastHumanText);
  const lastTurnHasEmail = EMAIL_REGEX.test(lastHumanText);
  const lastTurnHasContact = lastTurnHasPhone || lastTurnHasEmail;
  const lastTurnHasEmailOnly = lastTurnHasEmail && !lastTurnHasPhone;

  const phoneExplicitlyRefused =
    /\b(no|not|won'?t|don'?t|do not|can'?t|cannot|refuse|never|prefer not|rather not|not comfortable|not comfertale)\b[\s\S]{0,45}\b(phone|number|call|calling)\b/i.test(
      allHumanText
    ) ||
    /\b(just email|only email|email only|keep (?:it |things )?(?:in writing|on email|by email))\b/i.test(allHumanText);

  const contactExplicitlyRefused =
    contextualContactRefusal ||
    /\b(no|not now|won'?t|don'?t|do not|not|can'?t|cannot|refuse|never|prefer not|rather not|not comfortable|not comfertale)\b[\s\S]{0,50}\b(phone|number|email|info|information|contact|personal|details|security|secrtity|privacy)\b/i.test(
      allHumanText
    ) ||
    /\b(pricing first|prices? first|without my (?:info|number|email|details)|security reasons|secrtity reasons|privacy reasons)\b/i.test(
      allHumanText
    );

  const callDeclinedInChat =
    /\b(not available|aavailble|can'?t talk|cannot talk|busy|chat first|know chat|here in chat|not right now)\b/i.test(
      allHumanText
    ) || /\bno\b.*\b(available|aavailble|right now|call)\b/i.test(allHumanText);

  const lastTurnDeclinedCall =
    /\b(don'?t prefer|do not prefer|prefer not|not (?:right now|now|comfortable)|no call|can'?t call|cannot call|rather chat|keep (?:it )?in chat|chat here|only chat|dont prefer the call|don't prefer the call)\b/i.test(
      lastHumanText
    );

  const incompleteEmailHandle =
    !hasEmail &&
    /\b[a-zA-Z0-9._%+-]{4,30}\b/.test(lastHumanText) &&
    /\b(gmail|yahoo|hotmail|email|make sense|send|proposal)\b/i.test(lastHumanText) &&
    !lastHumanText.includes('@');

  const userAskingAboutCallStatus =
    /\b(are you calling|calling me now|did you call|haven'?t (?:received|recived|receved|recieved|got|heard)|waiting for (?:the )?call|phone is (?:already )?(?:in|on) (?:my )?hand|ring my phone|still waiting|didn'?t get any call|why haven'?t you called|did you ring|when are you calling|must be broken|phone.*broken|try on another day)\b/i.test(
      lastHumanText
    );

  const lastAgentMessageWasDialing =
    /\b(dialing your number|calling you right now|ringing your phone|dispatched our call|connecting our line)\b/i.test(
      lastAIText
    );

  const lastCallFailedNotice =
    /\b(didn'?t quite go through|wasn'?t able to connect|failed to connect|line was momentarily busy|carrier line|network rejection)\b/i.test(
      lastAIText
    );

  const lastAiWasInactivityCheck =
    /\b(?:are we (?:still )?connected|are you still there|still with me)\b/i.test(lastAIText);

  const userLeavingOrDeparting =
    /\b(have to leave|has to leave|wife is waiting|husband is waiting|in a meeting|gotta (?:go|run)|need to run|talk tomorrow|pick this up tomorrow|contact me there|reach out tomorrow|closing (?:the )?phone|leaving now|heading out|i'?ll think about it|i will think|let me think|i will (?:visit|check)|i'?ll get back to you|i'?ll (?:visit|check(?: out)?) (?:your |the )?(?:web)?site|visit your website)\b/i.test(
      lastHumanText
    );

  return {
    lastTurnHasImageAttachment,
    lastTurnHasDocAttachment,
    hasPhone,
    hasEmail,
    lastTurnHasContact,
    lastTurnHasEmailOnly,
    phoneExplicitlyRefused,
    contactExplicitlyRefused,
    callDeclinedInChat,
    lastTurnDeclinedCall,
    incompleteEmailHandle,
    userAskingAboutCallStatus,
    lastAgentMessageWasDialing,
    lastCallFailedNotice,
    lastAiWasInactivityCheck,
    userLeavingOrDeparting,
  };
}
