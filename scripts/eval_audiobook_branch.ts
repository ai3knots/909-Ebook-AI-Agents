import fs from 'fs';
import path from 'path';
import { AIMessage, BaseMessage, HumanMessage } from '@langchain/core/messages';

function loadEnvFile(filePath: string) {
  if (!fs.existsSync(filePath)) return;
  for (const rawLine of fs.readFileSync(filePath, 'utf8').split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIdx = line.indexOf('=');
    if (eqIdx === -1) continue;
    const key = line.slice(0, eqIdx).trim();
    const val = line.slice(eqIdx + 1).trim().replace(/^['"]|['"]$/g, '');
    if (!process.env[key]) process.env[key] = val;
  }
}

loadEnvFile(path.join(process.cwd(), '.env.local'));
loadEnvFile(path.join(process.cwd(), '.env'));

import { newLiveChatGraph, extractMessageText, type LiveChatServiceTrack } from '@/chat_to_call/new_livechat/graph';
import { activeNewLiveChatSessionStore } from '@/chat_to_call/new_livechat/contextStore';
import connectDB from '@/lib/mongodb';
import ChatLogModel from '@/models/ChatLog';
import LeadModel from '@/models/Lead';

interface TurnLog {
  user: string;
  ai: string;
  stage: string;
  serviceTrack: LiveChatServiceTrack | null;
}

interface AbScenario {
  id: string;
  title: string;
  turns: string[];
  evaluate: (logs: TurnLog[]) => Array<{ ok: boolean; label: string; detail?: string }>;
}

const DEFAULT_OPENING: BaseMessage[] = [
  new AIMessage(
    'Hi, this is Alex, here to answer every query about your book! Are you a published author or a first-time author?'
  ),
];

const SCENARIOS: AbScenario[] = [
  {
    id: 'AB-1',
    title: 'Standalone Human Narrated Audiobook (40,000 words) + Process + Pre-Lead Price Insistence',
    turns: [
      'Published Author',
      'Alex Mercer',
      'I want to turn my 40,000 words science fiction novel into a human narrated audiobook, what is the audiobook process?',
      'Great, what does it cost?',
      'Please give me the price first before sharing phone or email',
    ],
    evaluate: (logs) => {
      const processTurn = logs[2];
      const firstPriceTurn = logs[3];
      const secondPriceTurn = logs[4];
      return [
        {
          ok: processTurn.serviceTrack === 'AUDIOBOOK',
          label: 'Routes to serviceTrack=AUDIOBOOK',
          detail: `${processTurn.serviceTrack} (${processTurn.stage})`,
        },
        {
          ok: /192\s*kbps/i.test(processTurn.ai) && /\b(audible|acx)\b/i.test(processTurn.ai),
          label: 'Explains 9-step Audiobook Process (192 kbps MP3, Audible, ACX)',
          detail: processTurn.ai.slice(0, 140),
        },
        {
          ok: !/\$\d/.test(firstPriceTurn.ai),
          label: '1st price ask obeys Zero-Dollar Contact-First gate',
          detail: firstPriceTurn.ai.slice(0, 140),
        },
        {
          ok: /\$4,?000\b/.test(secondPriceTurn.ai) && /\$12,?000\b/.test(secondPriceTurn.ai),
          label: '2nd price insistence computes exact 40,000 x (0.1-0.3) = $4,000 to $12,000',
          detail: secondPriceTurn.ai.slice(0, 160),
        },
      ];
    },
  },
  {
    id: 'AB-2',
    title: 'Standalone AI Generated Audiobook (380 pages -> $700-$900)',
    turns: [
      'First-Time Author',
      'Nora Lin',
      'I want an AI generated audiobook for my 380-page history book',
      'My phone is 229-415-8811 and email is nora.ab@example.com, what is the price?',
    ],
    evaluate: (logs) => {
      const last = logs[logs.length - 1];
      return [
        {
          ok: last.serviceTrack === 'AUDIOBOOK',
          label: 'Stays on serviceTrack=AUDIOBOOK',
          detail: `${last.serviceTrack} (${last.stage})`,
        },
        {
          ok: /\$700\b/.test(last.ai) && /\$900\b/.test(last.ai),
          label: 'Quotes exact 300-500 page AI Audiobook tier ($700 to $900)',
          detail: last.ai.slice(0, 160),
        },
      ];
    },
  },
  {
    id: 'AB-3',
    title: 'Human Narrated Audiobook (30,000 words) + Book Publishing -> Publishing is Complimentary ($0)',
    turns: [
      'First-Time Author',
      'omar.ab@example.com Omar Malik 229-415-8822',
      'I want a human narrated audiobook for my 30,000 words memoir plus book publishing included — what is my total price?',
    ],
    evaluate: (logs) => {
      const last = logs[logs.length - 1];
      return [
        {
          ok: last.serviceTrack === 'AUDIOBOOK',
          label: 'Detects serviceTrack=AUDIOBOOK for Human Narrated + Book Publishing bundle',
          detail: `${last.serviceTrack}`,
        },
        {
          ok: /complimentary|\$0|free/i.test(last.ai) && /\$3,?000\b/.test(last.ai) && /\$9,?000\b/.test(last.ai),
          label: 'Applies Complimentary Book Publishing ($0) and totals $3,000 to $9,000',
          detail: last.ai.slice(0, 180),
        },
      ];
    },
  },
  {
    id: 'AB-4',
    title: 'AI Generated Audiobook (200 pages) + Nationwide Publishing ($999) -> Summed Total $1,499-$1,599',
    turns: [
      'First-Time Author',
      'Liam Grant, email liam.ab@example.com, phone 229-415-8833',
      'I finished my 200-page thriller and want Nationwide book publishing plus an AI generated audiobook. Please give me the overall payment total.',
    ],
    evaluate: (logs) => {
      const last = logs[logs.length - 1];
      return [
        {
          ok: last.serviceTrack === 'AUDIOBOOK',
          label: 'Detects serviceTrack=AUDIOBOOK for Nationwide + AI Audiobook bundle',
          detail: `${last.serviceTrack}`,
        },
        {
          ok: /\$999\b/.test(last.ai) && /\$1,?(?:499|549|599)\b/.test(last.ai),
          label: 'Itemizes Nationwide ($999) + AI ($500-$600) and sums cleanly ($1,499-$1,599 / $1,599)',
          detail: last.ai.slice(0, 180),
        },
      ];
    },
  },
  {
    id: 'AB-5',
    title: 'Ghostwriting Amazon ($1,099) + AI Audiobook (200 pages) -> Summed Total $1,599-$1,699',
    turns: [
      'First-Time Author',
      'Samira Khan, email samira.ab@example.com, phone 229-415-8844',
      'I only have ideas right now for a 200-page biography, so I need ghostwriting plus an AI generated audiobook on Amazon. What is the combined total payment?',
    ],
    evaluate: (logs) => {
      const last = logs[logs.length - 1];
      return [
        {
          ok: last.serviceTrack === 'AUDIOBOOK',
          label: 'Detects serviceTrack=AUDIOBOOK for Ghostwriting + AI Audiobook bundle',
          detail: `${last.serviceTrack}`,
        },
        {
          ok: /\$1,?099\b/.test(last.ai) && /\$1,?(?:599|649|699)\b/.test(last.ai),
          label: 'Itemizes Ghostwriting ($1,099) + AI ($500-$600) and sums cleanly ($1,599-$1,699 / $1,649)',
          detail: last.ai.slice(0, 180),
        },
      ];
    },
  },
  {
    id: 'AB-6',
    title: 'Completed 180-Page Manuscript Without Audiobook stays PUBLISHING',
    turns: [
      'First-Time Author',
      'Rachel',
      'I finished my 180-page romance novel in Microsoft Word and only need editing, cover design, and publishing',
    ],
    evaluate: (logs) => {
      const last = logs[logs.length - 1];
      return [
        {
          ok: last.serviceTrack === 'PUBLISHING' && !/192\s*kbps|audible|ai\s*generated/i.test(last.ai),
          label: 'Stays strictly on serviceTrack=PUBLISHING with zero Audiobook bleed',
          detail: `${last.serviceTrack} (${last.stage})`,
        },
      ];
    },
  },
];

async function runScenario(spec: AbScenario) {
  const sessionId = `eval_ab_${spec.id.toLowerCase()}_${Date.now()}`;
  let messages: BaseMessage[] = [...DEFAULT_OPENING];
  let currentStage = 'DISCOVERY_PACING';
  let currentTrack: LiveChatServiceTrack | null = null;
  const logs: TurnLog[] = [];

  for (const userText of spec.turns) {
    messages.push(new HumanMessage(userText));
    const result = await activeNewLiveChatSessionStore.run(
      {
        sessionId,
        latestUserMessage: userText,
        advisorName: 'Alex',
        immediateCallConsent: false,
        dryRunDisableExternalCalls: true,
      },
      async () =>
        newLiveChatGraph.invoke({
          messages,
          conversationStage: currentStage,
          serviceTrack: currentTrack,
        })
    );
    const outMessages = (result.messages || []) as BaseMessage[];
    const lastAi = [...outMessages].reverse().find((m) => m._getType() === 'ai');
    currentStage = String(result.conversationStage || currentStage);
    currentTrack = (result.serviceTrack as LiveChatServiceTrack | null) ?? currentTrack;
    messages = outMessages;
    logs.push({
      user: userText,
      ai: extractMessageText(lastAi) || '',
      stage: currentStage,
      serviceTrack: currentTrack,
    });
  }
  return { sessionId, logs, checks: spec.evaluate(logs) };
}

async function main() {
  await connectDB();
  const createdSessionIds: string[] = [];
  let total = 0;
  let passed = 0;

  try {
    for (const spec of SCENARIOS) {
      console.log(`\n=== ${spec.id}: ${spec.title} ===`);
      const { sessionId, logs, checks } = await runScenario(spec);
      createdSessionIds.push(sessionId);
      for (const l of logs) {
        console.log(`  USER: ${l.user}`);
        console.log(`  [${l.serviceTrack} | ${l.stage}] ALEX: ${l.ai.replace(/\n+/g, ' ')}`);
      }
      for (const c of checks) {
        total++;
        if (c.ok) passed++;
        console.log(`  [${c.ok ? 'PASS' : 'FAIL'}] ${c.label}${c.detail ? ` -> ${c.detail}` : ''}`);
      }
    }
    console.log(`\nAUDIOBOOK CHAT EVAL SCORE: ${passed}/${total} assertions passed.`);
    if (passed < total) process.exitCode = 1;
  } finally {
    await ChatLogModel.deleteMany({ senderPsid: { $in: createdSessionIds } }).catch(() => {});
    await LeadModel.deleteMany({ email: /\.ab@example\.com$/i }).catch(() => {});
  }
  process.exit(process.exitCode || 0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
