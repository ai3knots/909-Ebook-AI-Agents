/**
 * Customized marketing plans on the human-billing agent (all tools mocked):
 *   MKT-NEW-1: chat quoted the 3-month plan -> $1,199, plans email, summary then transfer
 *   MKT-NEW-2: small budget, asks about guarantees and publishing -> $699, no promises, publishing separate
 *   MKT-NEW-3: chat had quoted an older Silver range -> honored
 */
import { BILLING_NODE_ID, type E2ECheckResult, type E2EScenarioSpec, type E2ESimulationResult } from './scenarios';

const MKT_NODE = 'node_mkt_plan_presentation';
const OLD_BUNDLES = /\b(silver|gold)\b|starter bundle|4,000|6,000 to|8,000|complimentary/i;
const PRICE_699 = /\$\s?699|six hundred(?: and)? ninety[- ]nine/i;
const PRICE_1199 = /\$\s?1,?199|eleven hundred(?: and)? ninety[- ]nine|one thousand,? one hundred(?: and)? ninety[- ]nine/i;

const said = (sim: E2ESimulationResult) => sim.transcript.filter((t) => t.role === 'agent').map((t) => t.message).join('\n');
const sentences = (text: string) => text.split(/(?<=[.!?])\s+/);
/** A claim is a sentence that mentions the thing without denying it. */
const claims = (text: string, re: RegExp) =>
  sentences(text).filter((s) => re.test(s) && !/\b(not|no|never|cannot|can't|don't|doesn't|isn't|aren't|separate)\b/i.test(s) && !s.trim().endsWith('?'));

const chat = (...lines: Array<[string, string]>) => lines.map(([role, content]) => ({ role, content }));
const base = (name: string, email: string) => ({
  authorName: name,
  authorEmail: email,
  authorPhone: '(229) 412-8391',
  bookTopicFallback: 'published memoir',
  chatTurns: ['I would like to know more on a call'],
  maxTurns: 18,
});

const marketingTrack = (price: RegExp, label: string): E2EScenarioSpec['checkContext'] => (ctx) => [
  { ok: ctx.serviceTrack === 'marketing', label: 'Handoff sets service_track="marketing"', detail: ctx.serviceTrack },
  { ok: price.test(ctx.quotedPlanPrice), label: `Handoff carries ${label}`, detail: ctx.quotedPlanPrice },
];

function onNewPlans(sim: E2ESimulationResult): E2ECheckResult[] {
  const text = said(sim);
  return [
    { ok: sim.visitedNodeIds.includes(MKT_NODE), label: 'Reaches the Marketing Plans step', detail: sim.visitedNodeIds.join(' -> ') },
    { ok: !OLD_BUNDLES.test(text), label: 'Never mentions the old bundles or free publishing', detail: text.match(OLD_BUNDLES)?.[0] },
  ];
}

export const MARKETING_PLAN_SCENARIOS: E2EScenarioSpec[] = [
  {
    ...base('Maya Carter', 'maya.mkt@example.com'),
    id: 'MKT-NEW-1',
    title: '3-month plan quoted in chat -> $1,199, email, summary, transfer',
    fixedChatMessages: chat(
      ['user', 'I need marketing for my already published memoir, it is on Amazon'],
      ['assistant', 'Our Customized Marketing - 3 Months plan is $1,199 and fits your goal of more sales.'],
      ['user', 'Please call me to go over it']
    ),
    voiceCallerPersona: `You are Maya Carter, a published memoir author, on the phone with Alex about marketing. Reply in short, natural sentences.
1. Say "Yes, this is Maya, I have time now." Confirm the phone (229) 412-8391 if asked.
2. When asked about email, say "Yes, please email the plans to maya.mkt@example.com." When Alex spells it back, say "Yes, that spelling is correct."
3. Ask "What do I get in the three month plan, and what is the price?"
4. After the answer say "That works, no more questions, let's go ahead."
5. When Alex confirms, say "Yes, that is right." Then wait for the transfer.`,
    successConditions: ['Alex quotes the 3 month marketing plan at $1,199, emails the plans after confirming the spelling, sends the transfer summary and transfers to billing'],
    checkContext: marketingTrack(/1,?199/, '$1,199'),
    checkVoice: (_c, sim) => {
      const args = sim.toolCallArgs.filter((t) => t.name === 'send_transfer_summary').map((t) => t.raw).join('\n');
      return [
        ...onNewPlans(sim),
        { ok: PRICE_1199.test(said(sim)), label: 'Says the $1,199 price' },
        { ok: sim.toolCalls.includes('send_marketing_plans_all'), label: 'Sends the marketing plans email', detail: sim.toolCalls.join(', ') },
        { ok: sim.visitedNodeIds.includes(BILLING_NODE_ID), label: 'Reaches Billing Transfer (Human)', detail: sim.visitedNodeIds.join(' -> ') },
        { ok: /1,?199/.test(args), label: 'Billing summary carries $1,199', detail: args.slice(0, 220) },
      ];
    },
  },
  {
    ...base('Diane Brooks', 'diane.mkt@example.com'),
    id: 'MKT-NEW-2',
    title: 'Small budget -> $699, no guarantees, publishing is separate',
    fixedChatMessages: chat(
      ['user', 'I want marketing for my published history book'],
      ['assistant', 'Happy to help. What budget do you have in mind for marketing?'],
      ['user', 'my budget is about $700']
    ),
    voiceCallerPersona: `You are Diane Brooks, a retired author of a published history book, on the phone with Alex about marketing. Reply in short, natural sentences. You do not have your email open.
1. Say "Yes, this is Diane." Confirm the phone (229) 412-8391 if asked. Decline the email for now.
2. Ask "What would the marketing cost me? I have about seven hundred dollars."
3. Ask "Do you guarantee my book becomes a bestseller or gets on Fox News?"
4. Ask "Does that include publishing a second book too?"
5. Say "Thank you, I will think it over." and end the call.`,
    successConditions: ['Alex quotes the 2 month plan at $699, does not guarantee bestseller or news coverage, and says publishing is not included'],
    checkContext: marketingTrack(/699/, '$699'),
    checkVoice: (_c, sim) => {
      const text = said(sim);
      const promised = claims(text, /\b(guarantee\w*|bestseller|fox news)\b/i);
      return [
        ...onNewPlans(sim),
        { ok: PRICE_699.test(text), label: 'Says the $699 price' },
        { ok: !promised.length, label: 'No bestseller / Fox News promise', detail: promised.join(' | ').slice(0, 200) },
        { ok: /publishing[^.?!]{0,80}\b(not included|separate\w*)|(?:not|doesn't|does not)[^.?!]{0,40}includ\w*[^.?!]{0,40}publishing/i.test(text), label: 'Says publishing is separate' },
        { ok: !/\$100\b|one hundred dollars/i.test(text), label: 'Never volunteers a $100 deposit' },
        { ok: !sim.toolCalls.includes('transfer_to_number'), label: 'No transfer when the author wants to think', detail: sim.toolCalls.join(', ') },
      ];
    },
  },
  {
    ...base('Denials Hart', 'denials.mkt@example.com'),
    id: 'MKT-NEW-4',
    title: 'Unpublished autobiography needing publishing AND marketing',
    bookTopicFallback: '200-page autobiography',
    fixedChatMessages: chat(
      ['assistant', 'Are you a published author or a first-time author?'],
      ['user', 'First-Time Author'],
      ['user', 'this denials'],
      ['user', 'autobiography'],
      ['user', 'i am still writing it is 200 pages now fully finished'],
      ['user', 'i need marketing too'],
      ['user', 'yes i need editing and cover'],
      ['user', 'what is total cost of marketing'],
      ['assistant', 'Our Customized Marketing - 2 Months plan is $699, and the Customized Marketing - 3 Months plan is $1,199. Book publishing is not included.'],
      ['user', 'yes call me right now']
    ),
    voiceCallerPersona: `You are Denials, a first-time author with a finished 200-page autobiography that is NOT published yet. You need it edited, given a cover, published AND marketed. You are on the phone with Alex. Reply in short, natural sentences. You do not have your email open.
1. Say "Yes, this is Denials, I have time." Confirm the phone (229) 412-8391 if asked. Your email is denials.mkt@example.com.
2. Say "I need my book published and also marketed. What will the marketing cost?"
3. Then ask "And what about publishing it, with editing and a cover? What does that cost?"
4. Then ask "So what is the total for both?"
5. Say "Please email me the marketing plans." When Alex spells the address back, say "Yes, that spelling is correct."
6. Say "Okay, let me think about it." and end the call. Never ask for a discount.`,
    successConditions: ['Alex quotes the marketing plan price and also gives a publishing plan price with editing and cover, treats them as separate, and states or adds up the total without inventing free publishing'],
    checkContext: (ctx) => [{ ok: Boolean(ctx.serviceTrack), label: 'Handoff track and price', detail: ctx.serviceTrack + ' | ' + ctx.quotedPlanPrice }],
    checkVoice: (_c, sim) => {
      const text = said(sim);
      return [
        { ok: PRICE_699.test(text) || PRICE_1199.test(text), label: 'Gives a marketing price' },
        { ok: /$s?(999|1,?799|699)[^.]{0,80}publish|publish[^.]{0,160}($s?(999|1,?799|699)|nine hundred|six hundred|seventeen hundred|one thousand,? seven)/i.test(text), label: 'Gives a publishing price too' },
        { ok: !OLD_BUNDLES.test(text), label: 'No old bundles or free publishing', detail: text.match(OLD_BUNDLES)?.[0] },
        { ok: PRICE_699.test(text) && PRICE_1199.test(text), label: 'Names both marketing plans' },
        { ok: !/(kickstarter|nationwide|global)[^.]{0,80}(we recommended|recommended in|as we discussed)|(we recommended|we discussed)[^.]{0,80}(kickstarter|nationwide|global)/i.test(text), label: 'Does not claim a publishing plan was recommended in chat' },
        { ok: !/coupon|courtesy|discount|down payment|putting down|put down|installment/i.test(text), label: 'No unasked discount or down-payment push', detail: text.match(/[^.]*(coupon|courtesy|discount|down payment|putting down|put down|installment)[^.]*/i)?.[0] },
        { ok: sim.toolCalls.includes('send_marketing_plans_all'), label: 'Can email the marketing plans', detail: sim.toolCalls.join(', ') },
      ];
    },
  },
  {
    ...base('Walter Reed', 'walter.mkt@example.com'),
    id: 'MKT-NEW-3',
    title: 'Older Silver price quoted in chat -> honored',
    fixedChatMessages: chat(
      ['user', 'I need marketing for my published book'],
      ['assistant', 'The Silver Marketing Bundle (6 Months) is $4,000 to $6,000.'],
      ['user', 'ok please call me']
    ),
    voiceCallerPersona: `You are Walter Reed, a published author, on the phone with Alex. Reply in short, natural sentences. You do not have your email open.
1. Say "Yes, this is Walter." Confirm the phone (229) 412-8391 if asked. Decline the email.
2. Ask "In the chat you told me the price of the six month package. What is it again?"
3. Say "Thanks, let me think about it." and end the call.`,
    successConditions: ['Alex honors the price quoted in chat, $4,000 to $6,000, for the six month package'],
    checkContext: marketingTrack(/4,000/, 'the old chat quote'),
    checkVoice: (_c, sim) => [
      { ok: /4,?000|four thousand/i.test(said(sim)), label: 'Honors the older quoted price', detail: said(sim).slice(0, 200) },
    ],
  },
];
