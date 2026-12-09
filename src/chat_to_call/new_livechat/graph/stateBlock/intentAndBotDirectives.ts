import type { SessionStateAnalysis } from '../sessionAnalyzer';
import type { LiveChatVisitorIntent } from '../state';
import { getSessionBrand } from '../../sessionBrand';

function getBotChallengeAngle(challengeCount: number): string {
  if (challengeCount <= 2) {
    return 'Angle: Laugh it off lightly (agree that text chat can feel automated) and suggest a quick 2-minute live phone call right now as the fastest way to prove you are a real person at your desk - asking for their phone number and email address.';
  }
  if (challengeCount === 3) {
    return 'Angle: React naturally and specifically to their exact message/test (e.g. if they asked math trivia like 2+2, casually toss out the answer or tease that you handle publishing not math quizzes) and invite them to drop their phone number and email so you can prove you are human on a quick call right now.';
  }
  if (challengeCount === 4) {
    return 'Angle: Keep it warm, candid, and low-ego - acknowledge it is totally fine to be skeptical online, introduce a fresh voice-to-voice angle ("If you want to hear an actual human voice instead of guessing over text..."), and ask for their phone number and email.';
  }
  return 'Angle: Stay relaxed and conversational (avoid sounding pushy or repetitive); react specifically to their latest test (e.g. Spanish/prompt test), decline translating internal notes playfully, and either offer a quick call with their number & email or invite them back whenever they are ready to chat about their book.';
}

function buildBotProbeDirectives(opts: {
  s: SessionStateAnalysis;
  resolvedAdvisorName: string;
  unlockedHookGuidance: string;
  aiMessagesText: string[];
  botJokeUsedCount: number;
  humanBotChallengeCount: number;
}): string[] {
  const { s, resolvedAdvisorName, unlockedHookGuidance, aiMessagesText, botJokeUsedCount, humanBotChallengeCount } = opts;
  const nextPendingQuestion = !s.contactHookUnlocked
    ? s.nextMissingBookQuestion
    : s.leadCaptured
      ? 'Would you like me to give you a quick call right now, or is there a specific time that works best for you?'
      : unlockedHookGuidance;

  if (botJokeUsedCount === 0 && !s.leadCaptured) {
    return [
      `- CRITICAL BOT / AI QUESTION DIRECTIVE (1ST TIME ONLY): The customer is asking if you are a bot or AI ("${s.lastHumanText}") for the first time!
  • Bubble 1: MUST start with this exact sentence:
    "I am not a BOT, 1+1=3 , LOL, This is ${resolvedAdvisorName}, Sr. Publishing Consultant for ${getSessionBrand().company.legalName}."
  • Put a blank line (\\n\\n) after "LLC." so Bubble 2 is a separate bubble!
  • Bubble 2: Ask ONLY the single next pending question (${nextPendingQuestion}).
  • STRICT BAN: NEVER say "Yes, I am an AI" or "I am an AI publishing advisor"!`,
    ];
  }

  const priorAiOpenings = aiMessagesText
    .slice(-3)
    .map((t, i) => `  - Prior reply #${i + 1}: "${t.slice(0, 120)}"`)
    .join('\n');

  if (!s.leadCaptured) {
    return [
      `- CRITICAL FOLLOW-UP BOT SKEPTICISM -> LEAD CAPTURE CALL HOOK DIRECTIVE (HIGHEST PRIORITY — MUST BE 100% FRESH WORDING ON CHALLENGE #${humanBotChallengeCount}!): The visitor is still doubting or testing whether you are an AI ("${s.lastHumanText}") and we do NOT have their phone number/email yet!
  • STRICT IRON BANS:
    1) NEVER repeat "I am not a BOT", "1+1=3", or "LOL"!
    2) NEVER repeat or copy ANY sentence, opening, or structure from your earlier replies below:
${priorAiOpenings || '  (none yet)'}
    3) Write a COMPLETELY NEW, spontaneous 1-to-2 sentence reply tailored specifically to "${s.lastHumanText}"!
  • ${getBotChallengeAngle(humanBotChallengeCount)}
  • Make sure you still ask for their best phone number and email address in fresh words so we can connect by call!`,
    ];
  }

  return [
    `- CRITICAL POST-LEAD BOT REASSURANCE DIRECTIVE (HIGHEST PRIORITY — LEAD ALREADY CAPTURED, MUST BE FRESH WORDING!): The customer is asking/testing if you are an AI ("${s.lastHumanText}") and we ALREADY have their phone number/email!
  • STRICT IRON BANS: NEVER say "I am not a BOT" or "1+1=3", NEVER ask for phone/email again, and NEVER repeat any previous reply below:
${priorAiOpenings || '  (none yet)'}
  • React specifically to "${s.lastHumanText}" in a fresh, warm human tone starting with "I am ${resolvedAdvisorName}..." (no template copying!) and either offer to call them right now on the number they shared or continue talking about their book.`,
  ];
}

/** Builds top-priority semantic intent directives (bot probe, departing rescue, anti-repetition). */
export function buildSemanticIntentDirectives(opts: {
  s: SessionStateAnalysis;
  visitorIntent: LiveChatVisitorIntent;
  effectiveAuthorName: string | null;
  resolvedAdvisorName: string;
  unlockedHookGuidance: string;
  aiMessagesText: string[];
  botJokeUsedCount: number;
  humanBotChallengeCount: number;
}): { handled: boolean; directives: string[] } {
  const { s, visitorIntent, effectiveAuthorName, resolvedAdvisorName, botJokeUsedCount } = opts;
  const directives: string[] = [];

  if (botJokeUsedCount >= 1) {
    directives.push(
      `- STRICT ANTI-REPETITION BAN ON "1+1=3": You ALREADY used the "I am not a BOT, 1+1=3 , LOL" joke earlier in this conversation! NEVER write "I am not a BOT", "1+1=3", or "LOL, This is ${resolvedAdvisorName}" again under ANY circumstance!`
    );
  }

  if (visitorIntent === 'ASKING_IF_BOT_OR_AI') {
    directives.push(...buildBotProbeDirectives(opts));
    return { handled: true, directives };
  }

  if (visitorIntent === 'DEPARTING_OR_BUSY_WITHOUT_CONTACT' && !s.leadCaptured) {
    directives.push(
      effectiveAuthorName
        ? `- CRITICAL DEPARTURE / GOTTA RUN RESCUE DIRECTIVE (HIGHEST PRIORITY — DO NOT LET LEAD LEAVE WITHOUT SCHEDULING & CONTACT!): The customer indicated they have to go / head out / are busy right now ("${s.lastHumanText}") and we do NOT have their phone number yet!
  • STRICT IRON BAN: NEVER just wish them a good afternoon or say "feel free to reach out later whenever you're settled"! You MUST ask to schedule a call and collect their contact info RIGHT NOW!
  • Reply in 1 warm, direct bubble:
    "No problem at all, ${effectiveAuthorName}! How about we schedule a call to connect? Please drop in your phone number, email, and the best time (and time zone) for us to hop on a call?"`
        : `- CRITICAL DEPARTURE / GOTTA RUN RESCUE DIRECTIVE (HIGHEST PRIORITY — DO NOT LET LEAD LEAVE WITHOUT SCHEDULING & CONTACT!): The customer indicated they have to go / head out / are busy right now ("${s.lastHumanText}") and we do NOT have their name or phone number yet!
  • STRICT IRON BAN: NEVER just wish them a good afternoon or let them leave without asking to schedule a call!
  • Reply in 1 warm, direct bubble:
    "No problem at all! How about we schedule a call to connect? Please drop in your name, phone number, email, and the best time (and time zone) for us to hop on a call?"`
    );
    return { handled: true, directives };
  }

  if (visitorIntent === 'DEPARTING_FOLLOWUP_WITHOUT_CONTACT' && !s.leadCaptured) {
    directives.push(
      `- CRITICAL DEPARTING FOLLOW-UP RESCUE DIRECTIVE (HIGHEST PRIORITY — VISITOR REPLIED "${s.lastHumanText}" WITHOUT SHARING CONTACT YET!): You just asked the departing visitor to schedule a call and share their contact info, and they replied "${s.lastHumanText}" without dropping their phone number or email yet!
  • STRICT IRON BAN: NEVER say "Take your time! Have a wonderful afternoon!" or close the conversation!
  • Reply warmly in 1 concise bubble right before they disconnect:
    "I would really appreciate you sharing your ${effectiveAuthorName ? 'phone number, email, and best time (and time zone) to hop on a call' : 'name, phone number, email, and best time (and time zone) to hop on a call'} before you head out${effectiveAuthorName ? `, ${effectiveAuthorName}` : ''}, just in case we get disconnected!"`
    );
    return { handled: true, directives };
  }

  return { handled: false, directives };
}
