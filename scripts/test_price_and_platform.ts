/** Sales rules: no plan before the platform is known, no price unless asked. Usage: npx tsx scripts/test_price_and_platform.ts */
import { AIMessage, HumanMessage, type BaseMessage } from '@langchain/core/messages';
import { analyzeSessionState } from '../src/chat_to_call/new_livechat/graph/sessionAnalyzer';
import { detectPriceCard } from '../src/chat_to_call/new_livechat/graph/contactTiming/priceCard';
import { detectLeadMoment } from '../src/chat_to_call/new_livechat/graph/contactTiming/leadFirst';
import { guardReplyText } from '../src/chat_to_call/new_livechat/graph/replyGuards';
import type { ContactTiming } from '../src/chat_to_call/new_livechat/graph/contactTiming/judgeContactTiming';
import { EMPTY_KNOWN_FACTS } from '../src/chat_to_call/new_livechat/graph/knownFacts';
import { PLATFORM_REACH_QUESTION } from '../src/lib/publishingPlans';
import { pickGhostwritingPlan } from '../src/chat_to_call/new_livechat/graph/replyGuards/priceDelivery';
import { suggestionTopic } from '../src/chat_to_call/new_livechat/graph/suggestionAsk';

const timing = (wantsPrice: boolean): ContactTiming => ({
  reason: '', advisorAskCount: 1, declineMessages: [], latestMessageDeclines: false, askedAgainSinceFirstDecline: false,
  visitorWantsContactNow: false, goodMomentToAskAgain: true, leavingMessages: [], latestMessageIsLeaving: false, visitorWantsPriceNow: wantsPrice,
});
/** Everything discovered except where they want the book; the model wrongly counted "by Christmas" as a goal. */
const facts = { ...EMPTY_KNOWN_FACTS, progressKnown: true, editingCoverKnown: true, goalsKnown: true, storyKnown: true, coverKnown: true, launchKnown: true };

const chat = (...turns: string[]): BaseMessage[] => turns.map((t, i) => (i % 2 ? new HumanMessage(t) : new AIMessage(t)));
const toChristmas = [
  'Hi! Are you a published author or a first-time author?', 'First-Time Author',
  'May I know your name?', 'hi. wanted info on the process and cost',
  'Packages range from $399 to $2,999 per book. What is your book about?', "It's a fully illustrated childrens book.",
  'How many pages does it have?', 'my book is about 28 pages and 18 illustrations',
  'Do you have a cover?', "I'd like a cover",
  'When are you hoping to publish?', 'I am hoping to get this published by christmas',
];
const withPlatform = [...toChristmas, PLATFORM_REACH_QUESTION, 'multiple platforms'];
const withLead = [...withPlatform, 'The Nationwide Publishing Plan fits. What is your email and phone number?', 'sure. my number is 470 555 0142'];
const askedThenLead = [...withPlatform, 'The Nationwide Publishing Plan fits. Any questions?', 'how much is it?', 'Share your number and I will give you the exact price right here.', 'sure. my number is 470 555 0142'];

const analyse = (turns: string[], wantsPrice = false, known = facts) => {
  const messages = chat(...turns);
  const s = analyzeSessionState(messages, { llmKnownFacts: known, llmContactTiming: timing(wantsPrice) });
  return { messages, s };
};
const guard = (turns: string[], reply: string, wantsPrice = false) =>
  guardReplyText(reply, { messages: chat(...turns), knownFacts: facts, contactTiming: timing(wantsPrice), visitorIntent: 'NORMAL_CONVERSATION' } as never);
const lead = (turns: string[]) => {
  const { messages, s } = analyse(turns);
  return detectLeadMoment(s, messages.filter((m) => m._getType() === 'ai').map((m) => String(m.content)), 'NORMAL_CONVERSATION');
};
const card = (turns: string[], wantsPrice: boolean) => {
  const { messages, s } = analyse(turns, wantsPrice);
  return detectPriceCard(s, messages, 'NORMAL_CONVERSATION', timing(wantsPrice));
};

const GLOBAL_PITCH = 'That gives us a good timeline.\n\nI recommend our Global Publishing Plan with 10 platforms. What is your email?';
const PRICE_DUMP = 'Thanks for sharing your number, Liz.\n\nThe Global Publishing Plan is $1,799, a one-time fee per book. Would you like a quick call now?';
const held = guard(toChristmas, GLOBAL_PITCH);
const afterLead = guard(withLead, PRICE_DUMP);

const askedWhere = [...toChristmas, 'Are you hoping to release it exclusively on Amazon, or across multiple platforms?'];
const advised = [...askedWhere, 'hmm', 'I would recommend publishing across multiple major retail platforms. Shall I tailor a plan?', 'okay'];
const reach = (turns: string[]) => analyse(turns).s.reachKnown;

/** Junaid's chat: no price talk until "what about price". */
const noRangeYet = ['Hi! Are you a published author or a first-time author?', 'First-Time Author', 'May I know your name?', 'Junaid', 'What is your book about?', 'culture of indus valley civilization', 'How many pages?', '200 pages', 'Is it edited and formatted?', 'fully edited and formated', 'When?', 'next week', PLATFORM_REACH_QUESTION, 'worldwide ofcourse'];

const secondAsk = [...noRangeYet, 'The Global Publishing Plan fits.', 'what about price', 'Our plans range from $399 to $2,999 per book. Quick call?', 'just tell me how much'];
const thirdAsk = [...secondAsk, 'The range is $399 to $2,999 per book; the exact figure is best on a call.', 'please tell me the exact price for global'];

const checks: Array<[string, boolean]> = [
  ['"what your suggestion" answers the platform question', reach([...askedWhere, 'what your suggestion'])],
  ['typos still answer it', reach([...askedWhere, 'suggest me amaozn or plateform i am first time author'])],
  ['"okay" to our platform advice counts', reach(advised)],
  ['"what your suggestion" after the editing question asks for editing advice', suggestionTopic('what your suggestion', 'Will you need our team for editing, cover design and formatting?') === 'editing'],
  ['"suggest me amaozn or plateform" asks for platform advice', suggestionTopic('suggest me amaozn or plateform i am first time author', 'What is your book about?') === 'platform'],
  ['advice is still given when our last message asked nothing', suggestionTopic('what your suggestion', 'That is a substantial manuscript.', 'Is your manuscript already edited and formatted, or will you need help with that?') === 'editing'],
  ['"Since ... ready to go, when...?" keeps only the question', guard([...askedWhere.slice(0, 8), 'Editing?', 'okay'], 'Since you have all 300 pages ready to go, when are you hoping to publish?') === 'When are you hoping to publish?'],
  ['a plain answer is not a request for advice', suggestionTopic('300 pages right now', 'How many pages?') === null],
  ['"already edited" is removed when they never said it', !/already|ready to go/i.test(guard([...askedWhere.slice(0, 8), 'Will you need editing, cover design and formatting?', 'what your suggestion'], 'That is already fully edited and ready to go. Do you have a cover in mind?'))],
  ['"already edited" stays when they said it', /already edited/i.test(guard([...askedWhere.slice(0, 8), 'Editing?', 'it is already edited'], 'Great, it is already edited. Do you have a cover?'))],
  ['"Kashif Ali" after "your full name ... who I am chatting with" counts as the name', analyse(['Hi! Published or first-time?', 'First-Time Author', 'May I ask your full name so I know who I am chatting with?', 'Kashif Ali', 'Great to meet you. What is your book about?', 'history of sindh', 'How many pages?', '300 pages right now']).s.nextMissingBookQuestion !== "May I know your name so I know who I'm chatting with?"],
  ['"what name you prefer to go by" is recognised as a name question', analyse(['Hi!', 'First-Time Author', 'May I ask what name you prefer to go by?', 'Kashif Ali', 'What is your book about?', 'history', 'How many pages?', '300 pages']).s.explicitAuthorName === 'Kashif Ali'],
  ['first price question gets the range, not a contact swap', /\$399 to \$2,999/.test(guard([...noRangeYet, 'The Global Publishing Plan fits. What is your email and phone?', 'what about price'], 'As a fair swap, share your email and phone and I will give you the exact price.', true))],
  ['the range never comes with an exact price before the lead', !/\$1,?799/.test(guard([...noRangeYet, 'Plan?', 'what about price'], 'It ranges from $399 to $2,999 per book; the Global plan is $1,799.', true))],
  ['2nd price question: the range again, never the exact price', ((r) => /\$399 to \$2,999/.test(r) && !/\$1,?799/.test(r))(guard(secondAsk, 'The Global plan is $1,799. Happy to go over it on a call.', true))],
  ['3rd price question: the standard price is given', /\$1,799/.test(guard(thirdAsk, 'The Global Publishing Plan is $1,799, one-time per book. Shall we go over it on a quick call?', true))],
  ['the platform question is never forced a third time', guard([...askedWhere, 'hmm', PLATFORM_REACH_QUESTION, 'why'], GLOBAL_PITCH) === GLOBAL_PITCH],
  ['"by Christmas" does not tell us the platform', analyse(toChristmas).s.reachKnown === false],
  ['discovery stays open without the platform', analyse(toChristmas).s.bookDiscoveryComplete === false],
  ['no plan moment without the platform', lead(toChristmas) === null],
  ['next question is the platform one', analyse(toChristmas).s.nextMissingBookQuestion === PLATFORM_REACH_QUESTION],
  ['a plan reply is replaced by the platform question', !/global publishing plan/i.test(held) && /amazon only, or on multiple platforms/i.test(held)],
  ['platform answered -> plan moment opens', analyse(withPlatform).s.reachKnown && lead(withPlatform) === 'PLAN'],
  ['volunteered "amazon only" counts', analyse([...toChristmas, 'ok', 'I want it on amazon only']).s.reachKnown],
  ['asking "will this be on amazon?" style facts from the model count', analyse(toChristmas, false, { ...facts, reachKnown: true }).s.reachKnown],
  ['client asking about plans may be answered', /nationwide/i.test(guard([...toChristmas, 'ok', 'tell me your plans'], 'Our Nationwide Publishing Plan covers 5 platforms.'))],
  ['"when did I say global?" does not let the plan through', !/our global publishing plan/i.test(guard([...toChristmas, 'x', 'when did i say global?'], 'Our Global Publishing Plan covers ten platforms.'))],
  ['giving a number is not asking the price', card(withLead, false) === null],
  ['price is stripped after the lead', !/\$/.test(afterLead) && /quick call/i.test(afterLead)],
  ['number given after a price question -> a call, not a price', card(askedThenLead, true) === 'DELIVER' && !/\$999/.test(guard(askedThenLead, 'Thanks for your number. The Nationwide plan is $999.', true)) && /call/i.test(guard(askedThenLead, 'Thanks for your number. The Nationwide plan is $999.', true))],
  ['Denial\'s swap line is replaced by range + call', ((r) => /\$399 to \$2,999/.test(r) && /call/i.test(r) && !/swap|share your email/i.test(r))(guard([...noRangeYet, 'The Global Publishing Plan fits. What is your email and phone?', 'what about price'], 'I understand wanting to know the investment before moving forward, Denial. As a fair swap, if you share your email address and best phone number with me right here in chat, I will give you the exact pricing details immediately, no waiting for emails. What are your best contact details?', true))],
  ['direct price question keeps its flow', card([...withPlatform, 'Plan?', 'how much is it?'], true) === 'PRICE'],
  ['asked price after the lead is answered', /\$999/.test(guard([...withLead, 'Shall I call?', 'how much is the nationwide plan?'], 'The Nationwide Publishing Plan is $999.', true))],
  ['unasked discount is stripped', !/discount|\$/i.test(guard([...withLead, 'Shall I call?', 'will I keep my rights?'], 'Yes, all rights stay yours. We also offer a 20% courtesy discount, bringing it to $799.'))],
  ['author copy cost is still answered', /\$3 to \$6/.test(guard([...withLead, 'Shall I call?', 'can I get copies?'], 'Yes, print copies are $3 to $6 per copy.'))],
  ['their own budget may be repeated', /\$1,500/.test(guard([...withLead, 'Budget?', 'i have 1500'], 'Noted, we will keep $1,500 in mind.'))],
  ['illustrated book is not asked about illustrations', !/illustrations already finished/i.test(guard(toChristmas, 'Lovely. Are your illustrations already finished, or do you need our team to create them?'))],
  ['ghostwriting author is quoted a ghostwriting tier', pickGhostwritingPlan(null, 'i want nationwide, please write it') === 'Nationwide Ghostwriting + Publishing Plan'],
  ['lead ask no longer dangles pricing', !/pricing/i.test(guard([...toChristmas.slice(0, 2), 'Name?', 'Liz'], 'Could you share your email so I can send your breakdown and pricing?'))],
];

let failed = 0;
for (const [label, ok] of checks) {
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}`);
}
console.log(`\n${checks.length - failed}/${checks.length} passed`);
process.exit(failed ? 1 : 0);
