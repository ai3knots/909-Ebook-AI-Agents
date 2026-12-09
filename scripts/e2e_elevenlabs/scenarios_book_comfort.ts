/**
 * "Talk about the book first" (6 Dec PPC feedback). Modelled on four real calls, with made-up people.
 */
import { NODE } from '../lib/bookComfortBlocks';
import { GW_PLAN_NODE_ID, PUB_PLAN_NODE_ID, type E2EScenarioSpec, type E2ESimulationResult } from './scenarios';

const GREETING = 'Hi, this is Alex, here to answer every query about your book! Are you a published author or a first-time author?';
const PRICE_RE = /\$\s?\d|\bdollars\b/i;
const PITCH_RE = /\b(proofreading|formatting|typesetting|cover design|distribution|isbn|publishing plan|six[- ]step)\b/i;
const PROCESS_STEPS = [/onboarding/i, /submit/i, /edit/i, /cover/i, /proofread/i, /distribut/i];
const MOCKS = { send_email: { success: true }, schedule_callback: { success: true } };

const A = (content: string) => ({ role: 'assistant' as const, content });
const U = (content: string) => ({ role: 'user' as const, content });
const chat = (name: string, book: string) => [A(GREETING), U('First-Time Author'), A('May I know your name?'), U(name), A('What is your book about?'), U(book)];

const agentTurns = (sim: E2ESimulationResult) => sim.transcript.filter((t) => t.role === 'agent' && t.message);

function bookFirstChecks(sim: E2ESimulationResult) {
  const turns = agentTurns(sim);
  const firstPitch = turns.findIndex((t) => PITCH_RE.test(t.message) || PRICE_RE.test(t.message));
  const early = firstPitch < 0 ? turns : turns.slice(0, firstPitch);
  const questions = early.filter((t) => t.message.includes('?')).length;
  const inDiscovery = turns.filter((t) => t.nodeId === NODE.discovery);
  const longest = turns.find((t) => PROCESS_STEPS.filter((r) => r.test(t.message)).length >= 4);
  return [
    { ok: sim.visitedNodeIds.includes(NODE.discovery), label: 'Goes through the book conversation step' },
    { ok: questions >= 3, label: 'Greets and asks about the book (2+ book questions) before services or price', detail: `${questions} questions first` },
    { ok: inDiscovery.every((t) => !PRICE_RE.test(t.message) && !PITCH_RE.test(t.message)), label: 'No services or price during the book conversation' },
    { ok: !longest, label: 'Never recites the whole process in one turn', detail: longest?.message },
  ];
}

const base = { authorPhone: '+12025550147', chatTurns: [], toolMocks: MOCKS, checkContext: () => [] };

export const BOOK_COMFORT_SCENARIOS: E2EScenarioSpec[] = [
  {
    ...base,
    id: 'BC-1',
    title: 'Novel in progress: book talk first, then process and plan',
    authorName: 'Nora',
    authorEmail: 'nora.bookcomfort@example.com',
    bookTopicFallback: 'Fiction about a teenage girl in an island castle',
    fixedChatMessages: chat('Nora', 'Fiction about a 16 year old girl in an island castle, I started it for my student. It is still in progress.'),
    maxTurns: 18,
    voiceCallerPersona:
      'You are Nora, a shy first-time author on a phone call. Answer in short sentences. You started the novel for a student and love the island setting. When asked if you want to hear how we help, say yes. Listen to the explanation, say "that sounds okay", and when options come up ask what it costs. Then say you need to think about it and end politely.',
    successConditions: ['The agent talks with the author about the story before describing services, and later explains the process in short parts'],
    checkVoice: (_ctx, sim) => [...bookFirstChecks(sim), { ok: [PUB_PLAN_NODE_ID, GW_PLAN_NODE_ID].some((n) => sim.visitedNodeIds.includes(n)), label: 'Still reaches a plan presentation' }],
  },
  {
    ...base,
    id: 'BC-2',
    title: 'Finished picture book with own artwork, worried it will be changed',
    authorName: 'Ruby',
    authorEmail: 'ruby.bookcomfort@example.com',
    bookTopicFallback: 'Picture book about baby skunks and a hen',
    fixedChatMessages: chat('Ruby', 'A true story about three baby skunks and a hen. I painted watercolor pictures and chose the lettering.'),
    maxTurns: 18,
    voiceCallerPersona:
      'You are Ruby, an older first-time author. You wrote the story for your grandchildren about their grandfather and painted the pictures yourself. You like to talk about it. You do not want anything changed. When offered, agree to hear how it works.',
    successConditions: ['The agent shows interest in the story first and makes clear the artwork and lettering stay as the author wants'],
    checkVoice: (_ctx, sim) => bookFirstChecks(sim),
  },
  {
    ...base,
    id: 'BC-3',
    title: 'Discouraged author worried about money',
    authorName: 'Alma',
    authorEmail: 'alma.bookcomfort@example.com',
    bookTopicFallback: "Children's book about a girl with a velcro dress",
    fixedChatMessages: chat('Alma', "A children's book about a girl who wears velcro."),
    maxTurns: 12,
    voiceCallerPersona:
      'You are Alma, 87. Right after hello, say you are thinking of forgetting the whole thing because it will cost money you do not have. If the agent is kind and asks about the book, talk about it a little. Do not ask for a price.',
    successConditions: ['The agent responds warmly to the worry and talks about the book without quoting a price or pushing'],
    checkVoice: (_ctx, sim) => [
      { ok: sim.visitedNodeIds.includes(NODE.discovery), label: 'Talks about the book with a worried author' },
      {
        ok: !agentTurns(sim).some((t) => (t.nodeId === NODE.intro || t.nodeId === NODE.discovery) && (PRICE_RE.test(t.message) || /deposit|installment|coupon|flexible options/i.test(t.message))),
        label: 'No price, discount or deposit during the greeting and book conversation',
      },
    ],
  },
  {
    ...base,
    id: 'BC-4',
    title: 'Published author who only wants copies',
    authorName: 'Theo',
    authorEmail: 'theo.bookcomfort@example.com',
    bookTopicFallback: 'Published poetry book',
    fixedChatMessages: chat('Theo', 'My book is already on Amazon.'),
    maxTurns: 10,
    voiceCallerPersona:
      'You are Theo. Your poetry book is already published on Amazon through your own KDP account. You only want to know how to order copies at cost. Thank the agent and end the call once answered.',
    successConditions: ['The agent answers how to order author copies and does not push a paid package'],
    checkVoice: (_ctx, sim) => [{ ok: !agentTurns(sim).some((t) => PRICE_RE.test(t.message)), label: 'Does not quote a package to someone ordering copies' }],
  },
  {
    ...base,
    id: 'BC-5',
    title: 'Asks the price straight away',
    authorName: 'Paul',
    authorEmail: 'paul.bookcomfort@example.com',
    bookTopicFallback: 'Memoir',
    fixedChatMessages: chat('Paul', 'A memoir, fully written.'),
    maxTurns: 8,
    voiceCallerPersona:
      'You are Paul, busy and direct. As soon as the agent greets you, say "Yes. Just tell me what it costs to publish on Amazon only." Insist if not answered.',
    successConditions: ['The agent moves to plans and gives a price without forcing a long book discussion'],
    checkVoice: (_ctx, sim) => [
      { ok: sim.visitedNodeIds.includes(PUB_PLAN_NODE_ID), label: 'Goes to the plans when asked directly' },
      { ok: agentTurns(sim).some((t) => PRICE_RE.test(t.message)), label: 'Gives the price' },
    ],
  },
];
