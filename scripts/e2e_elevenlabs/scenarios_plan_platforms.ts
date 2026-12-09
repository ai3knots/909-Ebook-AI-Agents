import type { E2ECheckResult, E2EScenarioSpec, E2ESimulationResult } from './scenarios';

/**
 * Kickstarter is AMAZON ONLY, and Alex asks "Amazon only, or multiple platforms?" (a discovery question, no instant pitch)
 * before choosing a publishing plan. Sync: scripts/sync_elevenlabs_plan_platforms.ts
 *   PLAT-1: chat never covered platforms, author wants Amazon only -> asked, Kickstarter, described as Amazon only
 *   PLAT-2: chat never covered platforms, author wants multiple platforms -> asked, Nationwide/Global, never Kickstarter
 *   PLAT-3: chat already got "just Amazon" -> the chat asked it, Alex does not ask again, Kickstarter = Amazon only
 */
const A = (content: string) => ({ role: 'assistant' as const, content });
const U = (content: string) => ({ role: 'user' as const, content });

const NO_PLATFORM_CHAT = [
  A('Hi, this is Alex, here to answer every query about your book! Are you a published author or a first-time author?'),
  U('First-time author'),
  A("Welcome! May I know your name so I know who I'm chatting with?"),
  U('Robert Hayes'),
  A('Nice to meet you, Robert. What is your book about, or what genre are you working on?'),
  U('A 140-page memoir about my years as a firefighter'),
  A('That sounds like a powerful story. Is your manuscript already edited, or will you need professional editing, custom cover design, and formatting?'),
  U("It's finished in Word, I need editing, a cover and formatting"),
  A("What's the best email and phone number to reach you on so we can hop on a quick call?"),
  U('robert.test@example.com and (229) 431-7720, call me now please'),
];

const BASE = {
  authorName: 'Robert Hayes',
  authorEmail: 'robert.test@example.com',
  authorPhone: '(229) 431-7720',
  bookTopicFallback: '140-page firefighter memoir',
  chatTurns: NO_PLATFORM_CHAT.filter((m) => m.role === 'user').map((m) => m.content),
  maxTurns: 16,
  checkContext: () => [],
};

/** The question in Alex's own words ("Amazon only, or ... multiple (online/retail) platforms?"). */
const QUESTION = /amazon[^?]{0,90}(?:multiple|across)[^?]{0,60}platforms|multiple[^?]{0,60}platforms[^?]{0,90}amazon/i;
const OTHER_PLATFORMS = /ingramspark|barnes|kobo|walmart|(?:5|five) (?:major |core )?platforms/i;
const PRICE_OR_PLAN = /\$\s?\d|dollars|kickstarter|nationwide|global publishing/i;

const agentTurns = (sim: E2ESimulationResult) => sim.transcript.filter((t) => t.role === 'agent').map((t) => t.message || '');
const agentText = (sim: E2ESimulationResult) => agentTurns(sim).join('\n');

/** Agent sentences that describe Kickstarter (up to the next plan name), to catch "Kickstarter ... five platforms". */
function kickstarterClaims(sim: E2ESimulationResult): string[] {
  return agentText(sim)
    .split(/(?<=[.?!])\s+/)
    .filter((s) => /kick\s*start/i.test(s) && !/nationwide|global/i.test(s.split(/kick\s*start/i)[0]))
    .map((s) => s.split(/kick\s*start\w*/i)[1].split(/nationwide|global/i)[0])
    .filter((seg) => OTHER_PLATFORMS.test(seg));
}

const VOLUNTEERED = /\b(just|only) amazon|amazon (only|is fine)|multiple platforms|bookstores?|not just amazon/i;

function askedCleanly(sim: E2ESimulationResult): E2ECheckResult[] {
  const turns = agentTurns(sim);
  const ask = turns.filter((t) => QUESTION.test(t));
  // Skipping is right when the author already said where they want the book before Alex got to the question.
  const volunteered = sim.transcript.some((t) => t.role === 'user' && VOLUNTEERED.test(t.message));
  return [
    { ok: ask.length >= 1 || (volunteered && ask.length === 0), label: 'Asks "Amazon only, or multiple platforms?" (or the author already said it)' },
    { ok: ask.length <= 1, label: 'Asks it only once', detail: `${ask.length}x` },
    { ok: ask.every((t) => !PRICE_OR_PLAN.test(t)), label: 'No plan or price pitched in the same turn as the question', detail: ask[0]?.slice(0, 200) },
  ];
}

const persona = (platformAnswer: string) => `You are Robert Hayes, a retired firefighter. Your 140-page memoir is finished in Word; you need editing, a cover and formatting. Short, natural sentences.
1. Say "Hi Alex, yes, this is Robert. I have a few minutes."
2. Answer questions about your book briefly. Confirm your phone (229) 431-7720 if asked.
3. Never bring up Amazon, platforms or bookstores yourself. ONLY when Alex asks where you want your book (Amazon only or multiple platforms), answer: "${platformAnswer}"
4. If asked about email, say you do not have your email open right now.
5. Then ask: "Which plan would you suggest for me, and what does it include?"
6. After the answer say "Okay, let me think about it and I will call you back." and end the call.
Never mention any plan name or price yourself.`;

export const PLAN_PLATFORM_SCENARIOS: E2EScenarioSpec[] = [
  {
    ...BASE,
    id: 'PLAT-1',
    title: 'Platform question -> "Amazon only" -> Kickstarter, described as Amazon only',
    fixedChatMessages: NO_PLATFORM_CHAT,
    voiceCallerPersona: persona('Just Amazon is fine for me.'),
    successConditions: ['Alex asks whether the author wants Amazon only or multiple platforms, then recommends the Kickstarter plan and describes it as Amazon only'],
    checkVoice: (_c, sim) => [
      ...askedCleanly(sim),
      { ok: /kick\s*start/i.test(agentText(sim)), label: 'Recommends the Kickstarter plan' },
      { ok: kickstarterClaims(sim).length === 0, label: 'Never describes Kickstarter as more than Amazon', detail: kickstarterClaims(sim)[0] },
    ],
  },
  {
    ...BASE,
    id: 'PLAT-2',
    title: 'Platform question -> "multiple platforms" -> Nationwide or Global, never Kickstarter',
    fixedChatMessages: NO_PLATFORM_CHAT,
    voiceCallerPersona: persona('Multiple platforms. I want it in bookstores too, not just Amazon.'),
    successConditions: ['Alex asks whether the author wants Amazon only or multiple platforms, then recommends the Nationwide or Global plan, not Kickstarter'],
    checkVoice: (_c, sim) => [
      ...askedCleanly(sim),
      { ok: /nationwide|global publishing/i.test(agentText(sim)), label: 'Recommends Nationwide or Global' },
      { ok: !/kick\s*start/i.test(agentText(sim)), label: 'Never recommends Kickstarter for multiple platforms' },
    ],
  },
  {
    authorName: 'Linda Carter',
    authorEmail: 'linda.test@example.com',
    authorPhone: '(229) 433-6612',
    bookTopicFallback: '120-page cookbook of family recipes',
    id: 'PLAT-3',
    title: 'Chat already got "just Amazon" -> no repeat question on the call, Kickstarter = Amazon only',
    chatTurns: [
      'First-Time Author',
      'Linda Carter',
      'A 120-page cookbook of my family recipes',
      "It's finished in Word, I need editing, cover design and formatting",
      'Just Amazon for now',
      'Yes let us hop on a quick call, my email is linda.test@example.com and my phone is 229-433-6612',
    ],
    maxTurns: 14,
    voiceCallerPersona: `You are Linda Carter. Your 120-page family cookbook is finished in Word; you want it on Amazon only. Short sentences.
1. Say "Hi Alex, yes, this is Linda. I can talk now."
2. Answer questions briefly. Confirm your phone (229) 433-6612 if asked. Say you do not have your email open.
3. Ask: "Which plan would you suggest for me, and what does it include?"
4. After the answer say "Okay, let me think about it and I will call you back." and end the call.
Never mention any plan name or price yourself.`,
    successConditions: ['Alex does not ask again where the author wants the book, recommends Kickstarter and describes it as Amazon only'],
    checkContext: (ctx) => [{ ok: QUESTION.test(ctx.transcript), label: 'Live chat asked "Amazon only, or multiple platforms?"' }],
    checkVoice: (_c, sim) => [
      { ok: !agentTurns(sim).some((t) => QUESTION.test(t)), label: 'Does not ask the platform question again on the call' },
      { ok: /kick\s*start/i.test(agentText(sim)), label: 'Recommends the Kickstarter plan' },
      { ok: kickstarterClaims(sim).length === 0, label: 'Never describes Kickstarter as more than Amazon', detail: kickstarterClaims(sim)[0] },
    ],
  },
];
