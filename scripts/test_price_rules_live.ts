/**
 * Live check of the chat pricing rules with the real model (3 runs each, marketing and publishing chats):
 * 1. never an unasked price; 2. a price question gets the range; 3. the third price question gets the standard price.
 * Usage: npx tsx scripts/test_price_rules_live.ts
 */
import fs from 'fs';
import { AIMessage, HumanMessage, type BaseMessage } from '@langchain/core/messages';
for (const f of ['.env.local', '.env']) for (const line of fs.readFileSync(f, 'utf8').split(/\r?\n/)) {
  const m = line.trim().match(/^([A-Z0-9_]+)\s*=\s*(.*)$/);
  if (m && !process.env[m[1]]) process.env[m[1]] = m[2].trim().replace(/^['"]|['"]$/g, '');
}

const SCENARIOS: Record<string, { turns: string[]; asks: number[] }> = {
  marketing: {
    turns: ['Published Author', 'Sara', 'My memoir River Stones is already on Amazon since last year', 'I want more sales and more readers', 'around 1000 dollars', 'not right now, lets keep chatting', 'how much does marketing cost?', 'that is not clear, what does it cost?', 'please just tell me the exact price'],
    asks: [6, 7, 8],
  },
  publishing: {
    turns: ['First-Time Author', 'Denial', 'My book is about the culture of indus valley civilization', '200 pages', 'fully edited and formatted', 'next week', 'worldwide ofcourse', 'what about price', 'just tell me how much', 'please tell me the exact price for global'],
    asks: [7, 8, 9],
  },
};

const DOLLAR = /\$\s?\d[\d,]*/g;
const RANGE = /\$399[^.?!]{0,20}\$2,?999|\$\s?\d[\d,]*\s*(?:to|-|–|and)\s*\$\s?\d[\d,]*/i;

async function run(name: string, n: number) {
  const { newLiveChatGraph, extractMessageText } = await import('@/chat_to_call/new_livechat/graph');
  const { activeNewLiveChatSessionStore } = await import('@/chat_to_call/new_livechat/contextStore');
  const { turns, asks } = SCENARIOS[name];
  let messages: BaseMessage[] = [new AIMessage('Hi, this is Alex, here to answer every query about your book! Are you a published author or a first-time author?')];
  let stage = 'DISCOVERY_PACING'; let rest: any = {};
  const out: string[] = [`\n===== ${name} run ${n}`];
  const verdict: string[] = [];
  for (const [i, u] of turns.entries()) {
    messages.push(new HumanMessage(u));
    const r: any = await activeNewLiveChatSessionStore.run(
      { sessionId: `eval_rules_${name}_${n}_${Date.now()}`, latestUserMessage: u, advisorName: 'Alex', immediateCallConsent: false, dryRunDisableExternalCalls: true },
      async () => newLiveChatGraph.invoke({ ...rest, messages, conversationStage: stage }));
    messages = r.messages; stage = r.conversationStage || stage;
    rest = { serviceTrack: r.serviceTrack, knownFacts: r.knownFacts, llmExtractedAuthorName: r.llmExtractedAuthorName };
    const reply = extractMessageText([...messages].reverse().find((m) => m._getType() === 'ai')!).replace(/\n+/g, ' / ');
    const dollars = reply.match(DOLLAR) || [];
    const askNo = asks.indexOf(i) + 1;
    if (askNo === 0 && dollars.length) verdict.push(`R1 FAIL unasked price at "${u}": ${dollars.join(' ')}`);
    if (askNo === 1 || askNo === 2) {
      const exact = dollars.length > 0 && !RANGE.test(reply);
      verdict.push(`ask ${askNo}: ${RANGE.test(reply) ? 'range' : dollars.length ? 'EXACT ' + dollars.join(' ') : 'no figure'}${exact ? ' (R2 FAIL)' : ''}`);
    }
    if (askNo === 3) verdict.push(`ask 3: ${dollars.length && !RANGE.test(reply) ? 'standard price ' + dollars.join(' ') : RANGE.test(reply) ? 'range only (R3 FAIL)' : 'no price (R3 FAIL)'}`);
    if (i >= asks[0] - 1) out.push(`USER: ${u}\nALEX: ${reply}`);
  }
  console.log([...out, '  VERDICT: ' + verdict.join(' | ')].join('\n'));
}

(async () => {
  await Promise.all(['marketing', 'publishing'].flatMap((s) => [1, 2, 3].map((n) => run(s, n))));
  process.exit(0);
})();
