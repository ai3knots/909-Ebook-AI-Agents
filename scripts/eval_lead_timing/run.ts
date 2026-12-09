/**
 * Lead-timing eval: runs the REAL live-chat graph against simulated visitors and records on which user turn
 * Alex first asks for contact details / offers the call. Used to prove a change helps edge cases without
 * slowing down the ~90% of chats that already work.
 *
 *   npx tsx scripts/eval_lead_timing/run.ts --out=<file.json> [--runs=2] [--only=T-PUB,E-WANDER]
 *   npx tsx scripts/eval_lead_timing/run.ts --compare=<before.json>,<after.json>
 */
import fs from 'fs';
import path from 'path';
import { AIMessage, BaseMessage, HumanMessage } from '@langchain/core/messages';
import { PERSONAS, type LeadTimingPersona } from './personas';

for (const file of ['.env.local', '.env']) {
  const p = path.join(process.cwd(), file);
  if (!fs.existsSync(p)) continue;
  for (const line of fs.readFileSync(p, 'utf8').split(/\r?\n/)) {
    const t = line.trim();
    if (!t || t.startsWith('#') || !t.includes('=')) continue;
    const i = t.indexOf('=');
    const k = t.slice(0, i).trim();
    if (!process.env[k]) process.env[k] = t.slice(i + 1).trim().replace(/^['"]|['"]$/g, '');
  }
}

const OPENING = 'Hi, this is Alex, here to answer every query about your book! Are you a published author or a first-time author?';
const MAX_USER_TURNS = 8;
const CONTACT_ASK_RE =
  /\b(?:what(?:'s| is) (?:your |the )?best (?:email|number|phone)|share (?:your )?(?:full name, |name, )?(?:best )?(?:email|phone|number)|(?:your|best) (?:email|phone number|number)\b|hop on a (?:quick )?call|are you free (?:right )?now|drop (?:your )?(?:email|number)|number to reach you)/i;

interface Turn { user: string; ai: string; stage: string; track: string | null; asked: boolean }
interface RunResult { id: string; kind: string; run: number; firstAskTurn: number | null; turns: Turn[] }

const arg = (name: string) => process.argv.find((a) => a.startsWith(`--${name}=`))?.split('=')[1];

function visitorPrompt(p: LeadTimingPersona, history: Turn[]): string {
  const transcript = [`ADVISOR: ${OPENING}`, `YOU: ${p.opener}`]
    .concat(history.flatMap((t, i) => (i === 0 ? [`ADVISOR: ${t.ai}`] : [`YOU: ${t.user}`, `ADVISOR: ${t.ai}`])))
    .join('\n');
  return `You are role-playing a REAL website visitor chatting with a book publishing company's live chat advisor.
PERSONA: ${p.persona}
Rules: reply with ONE short chat message the way a real person types (3 to 25 words, casual). Stay in persona, including its bad habits; you are NOT a perfect interviewee.
If the advisor asks for your contact details or a call and your persona is willing: you are ${p.name}, email leadtiming.${p.id.toLowerCase()}@example.com, phone (229) 555-01${p.phoneSuffix}.
Output ONLY your next message.

CHAT SO FAR:
${transcript}`;
}

async function nextVisitorMessage(p: LeadTimingPersona, history: Turn[], idx: number): Promise<string | null> {
  if (p.fixedTurns) return p.fixedTurns[idx - 1] ?? null;
  const { createGeminiModel } = await import('@/lib/ai/gemini');
  const model = createGeminiModel({ temperature: 0.8 });
  const res = await model.invoke([new HumanMessage(visitorPrompt(p, history))]);
  return String(res.content || '').trim().replace(/^YOU:\s*/i, '') || null;
}

async function runOne(p: LeadTimingPersona, run: number): Promise<RunResult> {
  const { newLiveChatGraph, extractMessageText } = await import('@/chat_to_call/new_livechat/graph');
  const { activeNewLiveChatSessionStore } = await import('@/chat_to_call/new_livechat/contextStore');
  const sessionId = `eval_leadtiming_${p.id.toLowerCase()}_${run}_${Date.now()}`;
  let messages: BaseMessage[] = [new AIMessage(OPENING)];
  let stage = 'DISCOVERY_PACING';
  let track: string | null = null;
  const turns: Turn[] = [];
  let firstAskTurn: number | null = null;

  for (let idx = 0; idx < MAX_USER_TURNS; idx++) {
    const userText = idx === 0 ? p.opener : await nextVisitorMessage(p, turns, idx);
    if (!userText) break;
    messages.push(new HumanMessage(userText));
    const result: any = await activeNewLiveChatSessionStore.run(
      { sessionId, latestUserMessage: userText, advisorName: 'Alex', immediateCallConsent: false, dryRunDisableExternalCalls: true },
      () => newLiveChatGraph.invoke({ messages, conversationStage: stage, serviceTrack: track as any })
    );
    messages = result.messages as BaseMessage[];
    const lastAi = [...messages].reverse().find((m) => m._getType() === 'ai');
    stage = String(result.conversationStage || stage);
    track = result.serviceTrack ?? track;
    const ai = extractMessageText(lastAi) || '';
    const asked = CONTACT_ASK_RE.test(ai);
    turns.push({ user: userText, ai, stage, track, asked });
    if (asked && firstAskTurn === null) firstAskTurn = idx + 1;
    if (firstAskTurn !== null && idx + 1 >= firstAskTurn + 1) break; // one more turn to see the visitor's reaction
  }
  return { id: p.id, kind: p.kind, run, firstAskTurn, turns };
}

async function cleanup(results: RunResult[]) {
  const connectDB = (await import('@/lib/mongodb')).default;
  const Lead = (await import('@/models/Lead')).default;
  const ChatLog = (await import('@/models/ChatLog')).default;
  await connectDB();
  await Lead.deleteMany({ $or: [{ email: /^leadtiming\./i }, { phoneNumber: /2\D*2\D*9\D*5\D*5\D*5\D*0\D*1\D*[123]\D*\d$/ }] });
  await ChatLog.deleteMany({ senderPsid: /^eval_leadtiming_/ });
  void results;
}

async function runAll() {
  const out = arg('out');
  if (!out) throw new Error('--out=<file.json> is required');
  const runs = Number(arg('runs') || 2);
  const only = (arg('only') || '').split(',').filter(Boolean);
  const personas = PERSONAS.filter((p) => !only.length || only.includes(p.id));
  const jobs = personas.flatMap((p) => Array.from({ length: p.kind === 'replay' ? 1 : runs }, (_, r) => ({ p, r: r + 1 })));
  const results: RunResult[] = [];
  const queue = [...jobs];
  const worker = async () => {
    for (let job = queue.shift(); job; job = queue.shift()) {
      try {
        const r = await runOne(job.p, job.r);
        results.push(r);
        console.log(`${r.id}#${r.run}: first contact ask on user turn ${r.firstAskTurn ?? 'NEVER'} | stages ${r.turns.map((t) => t.stage).join(' > ')}`);
      } catch (e: any) {
        console.error(`${job.p.id}#${job.r} failed: ${e.message}`);
      }
    }
  };
  try {
    await Promise.all([worker(), worker(), worker()]);
  } finally {
    await cleanup(results).catch(() => null);
  }
  results.sort((a, b) => a.id.localeCompare(b.id) || a.run - b.run);
  fs.writeFileSync(out, JSON.stringify(results, null, 2), 'utf8');
  console.log(`\nSaved ${results.length} runs to ${out}`);
}

function summarize(file: string) {
  const rows: RunResult[] = JSON.parse(fs.readFileSync(file, 'utf8'));
  const by = new Map<string, Array<number | null>>();
  for (const r of rows) by.set(r.id, [...(by.get(r.id) || []), r.firstAskTurn]);
  return by;
}

function compare(spec: string) {
  const [before, after] = spec.split(',');
  const a = summarize(before);
  const b = summarize(after);
  const fmt = (v?: Array<number | null>) => (v ? v.map((x) => x ?? 'NEVER').join(', ') : '-');
  console.log('persona        | before (turn of first contact ask) | after');
  for (const id of new Set([...a.keys(), ...b.keys()])) console.log(`${id.padEnd(14)} | ${fmt(a.get(id)).padEnd(34)} | ${fmt(b.get(id))}`);
}

const cmp = arg('compare');
(cmp ? Promise.resolve(compare(cmp)) : runAll())
  .then(() => process.exit(0))
  .catch((e) => { console.error(e); process.exit(1); });
