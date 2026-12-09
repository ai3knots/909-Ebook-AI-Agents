/** Hard limits around the LLM's contact-timing judgement. Usage: npx tsx scripts/test_contact_timing.ts */
import { resolveContactMove, type ContactMove } from '../src/chat_to_call/new_livechat/graph/contactTiming/resolveContactMove';
import type { ContactTiming } from '../src/chat_to_call/new_livechat/graph/contactTiming/judgeContactTiming';
import { keepRealDeclines } from '../src/chat_to_call/new_livechat/graph/contactTiming/refusalCue';
import { AIMessage, HumanMessage, type BaseMessage } from '@langchain/core/messages';
import { isSupersededByNewerMessage, pushMergedVisitorTurn } from '../src/chat_to_call/new_livechat/turnMerging';
import { toTopics } from '../src/chat_to_call/new_livechat/graph/stateBlock/stockQuestions';
import { softenStockAcknowledgement } from '../src/chat_to_call/new_livechat/graph/stateBlock/wordingRules';
import { PLATFORM_REACH_QUESTION } from '../src/lib/publishingPlans';

const base: ContactTiming = {
  reason: '', advisorAskCount: 1, declineMessages: ['not right now'], latestMessageDeclines: false,
  askedAgainSinceFirstDecline: false, visitorWantsContactNow: false, visitorWantsPriceNow: false, goodMomentToAskAgain: false, leavingMessages: [], latestMessageIsLeaving: false,
};
const facts = { keywordDeclinedNow: false, contactGiven: false, askingPrice: false };
const move = (t: Partial<ContactTiming>, f: Partial<typeof facts> = {}) => resolveContactMove({ ...base, ...t }, { ...facts, ...f });

const checks: Array<[string, ContactMove | string | boolean, ContactMove | string | boolean]> = [
  ['never asks in reply to a "no", even if the model calls it a good moment', move({ latestMessageDeclines: true, goodMomentToAskAgain: true }), 'ANSWER_ONLY'],
  ['holds while it is not a good moment', move({}), 'ANSWER_ONLY'],
  ['one softer ask at a good moment', move({ goodMomentToAskAgain: true }), 'KEEP_IN_TOUCH'],
  ['not a third time once asked again', move({ goodMomentToAskAgain: true, askedAgainSinceFirstDecline: true }), 'ANSWER_ONLY'],
  ['nothing after a second "no"', move({ goodMomentToAskAgain: true, declineMessages: ['not right now', 'no'] }), 'ANSWER_ONLY'],
  ['no more asking once the lead is captured', move({ goodMomentToAskAgain: true }, { contactGiven: true }), 'ANSWER_ONLY'],
  ['author asks for a call -> usual flow', move({ visitorWantsContactNow: true }), 'NORMAL'],
  ['passed-over invite is not repeated straight away', move({ declineMessages: [] }), 'ANSWER_ONLY'],
  ['price question after a passed-over invite keeps its own flow', move({ declineMessages: [] }, { askingPrice: true }), 'NORMAL'],
  ['before any invite nothing changes', move({ declineMessages: [], advisorAskCount: 0 }), 'NORMAL'],
  ['judge unavailable + keyword decline', resolveContactMove(null, { ...facts, keywordDeclinedNow: true }), 'ANSWER_ONLY'],
  ['stock question is not shown to the model', toTopics(`Ask: "${PLATFORM_REACH_QUESTION}"`).includes(PLATFORM_REACH_QUESTION), false],
  ['"amazon only" is never counted as a no', keepRealDeclines({ ...base, declineMessages: ['amazon only', 'next'] }, 'amazon only').declineMessages.length === 0, true],
  ['real refusals still count', keepRealDeclines({ ...base, declineMessages: ['not right now', "I don't want to", 'maybe later'] }, 'maybe later').declineMessages.length === 3, true],
  ['stock acknowledgement rewritten', softenStockAcknowledgement('I completely understand, Roger.'), 'Understood, Roger.'],
];

const history: BaseMessage[] = [new AIMessage('$999 one-time.'), new HumanMessage('Do I have to pay all of this')];
pushMergedVisitorTurn(history, 'altogether');
const both = 'Do I have to pay all of this\naltogether';
const burst: BaseMessage[] = [new HumanMessage('Do I have to pay all of this'), new HumanMessage('altogether')];
pushMergedVisitorTurn(burst, both);
const sent = (content: string, at: number) => [{ role: 'user' as const, content, timestamp: new Date(at) }];
const stored = [new HumanMessage('Do I have to pay all of this'), new HumanMessage('altogether')];
const agentCopy: BaseMessage[] = [...stored];
pushMergedVisitorTurn(agentCopy, 'altogether');

checks.push(
  ['merging is only for the AI: the original bubbles stay separate', stored.map((m) => String(m.content)).join('|'), 'Do I have to pay all of this|altogether'],
  ['split bubbles reach the agent as one message', String(history[1].content), both],
  ['a saved burst is not duplicated', burst.length === 1 && String(burst[0].content) === both, true],
  ['a newer message replaces the reply being written', isSupersededByNewerMessage(sent('altogether', 2000), 'Do I have to pay all of this', 1000), true],
  ['an internal call notice is never dropped', isSupersededByNewerMessage(sent('hello', 2000), '[SYSTEM_EVENT: missed call]', 1000), false],
  ['the message being answered never counts as newer', isSupersededByNewerMessage(sent('altogether', 2000), 'altogether', 1000), false],
);

let failed = 0;
for (const [label, got, want] of checks) {
  if (got !== want) failed++;
  console.log(`${got === want ? 'PASS' : 'FAIL'}  ${label}${got === want ? '' : ` (got ${got})`}`);
}
console.log(`\n${checks.length - failed}/${checks.length} passed`);
process.exit(failed ? 1 : 0);
