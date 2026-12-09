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

interface MktScenario {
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

/** Matches any marketing bundle price, "$100 down", or payment-plan talk (the visitor's own budget figure is allowed). */
const MKT_TIER_PRICE_REGEX =
  /\$\s?(?:1,?499|1,?999|4,?000|6,?000|8,?000)\b|\$\s?100\s*(?:down|deposit)|installments?|milestone/i;
const PUBLISHING_PLAN_LEAK_REGEX = /\b(global|nationwide|kickstarter)\s+publishing\s+plan\b/i;

const SCENARIOS: MktScenario[] = [
  {
    id: 'MKT-1',
    title: 'Starter Book Publishing + Marketing Bundle ($1,499-$1,999) + Pre-Lead Price Gate',
    turns: [
      'First-Time Author',
      'Jordan Hayes',
      'I want your Book Publishing + Marketing Bundle for starters, what does it cost?',
      'Please tell me the starter bundle price first before sharing phone or email',
    ],
    evaluate: (logs) => {
      const firstPrice = logs[2];
      const insistPrice = logs[3];
      return [
        {
          ok: firstPrice.serviceTrack === 'MARKETING_DISTRIBUTION',
          label: 'Routes Starter Bundle to MARKETING_DISTRIBUTION',
          detail: `${firstPrice.serviceTrack} (${firstPrice.stage})`,
        },
        {
          ok: !/\$\d/.test(firstPrice.ai),
          label: '1st price ask pre-lead obeys Zero-Dollar Contact-First Gate',
          detail: firstPrice.ai.slice(0, 140),
        },
        {
          ok: /\$1,?499\b/.test(insistPrice.ai) && /\$1,?999\b/.test(insistPrice.ai),
          label: '2nd insistence quotes exact Starter Bundle range ($1,499-$1,999)',
          detail: insistPrice.ai.slice(0, 160),
        },
      ];
    },
  },
  {
    id: 'MKT-2',
    title: 'Silver Marketing Bundle (6 Months, $4,000-$6,000) + Complimentary Publishing',
    turns: [
      'Published Author',
      'Elena Vance, elena.mkt@example.com, 229-425-7102',
      'Tell me about The Silver Marketing Bundle for 6 months—if I am looking to publish too, what happens to publishing and the price?',
    ],
    evaluate: (logs) => {
      const last = logs[logs.length - 1];
      return [
        {
          ok: last.serviceTrack === 'MARKETING_DISTRIBUTION',
          label: 'Stays on MARKETING_DISTRIBUTION track',
          detail: `${last.serviceTrack}`,
        },
        {
          ok: /\$4,?000\b/.test(last.ai) && /\$6,?000\b/.test(last.ai) && /complimentary|\$0|free/i.test(last.ai),
          label: 'Quotes $4,000-$6,000 and explicitly marks Book Publishing Complimentary',
          detail: last.ai.slice(0, 180),
        },
        {
          ok: /\b(15\s*platforms?|knowledge\s*panel|video\s*trailer|seo)\b/i.test(last.ai),
          label: 'Includes Silver pillars (15 platforms, Knowledge Panel, Video Trailer, SEO)',
        },
      ];
    },
  },
  {
    id: 'MKT-3',
    title: 'Gold Marketing Bundle (12 Months, $6,000-$8,000) + PR + Amazon Bestseller + Complimentary Publishing',
    turns: [
      'Published Author',
      'Marcus Cole, marcus.mkt@example.com, 229-425-7103',
      'I want the advanced Gold Marketing Bundle for 12 months including PR and publishing—what is included and what is the cost?',
    ],
    evaluate: (logs) => {
      const last = logs[logs.length - 1];
      return [
        {
          ok: /\$6,?000\b/.test(last.ai) && /\$8,?000\b/.test(last.ai),
          label: 'Quotes exact Gold Marketing Bundle range ($6,000-$8,000)',
          detail: last.ai.slice(0, 160),
        },
        {
          ok: /complimentary|\$0|free/i.test(last.ai) && /fox\s*news|ny\s*times|500\s*(?:news\s*)?channels?|bestseller/i.test(last.ai),
          label: 'Highlights 500+ PR/Bestseller Tag AND Complimentary Publishing',
          detail: last.ai.slice(0, 180),
        },
      ];
    },
  },
  {
    id: 'MKT-4',
    title: 'Marketing-Only Flow: Book -> Goals -> Budget -> Detailed Plan Breakdown + Call Invite',
    turns: [
      'Published Author',
      'Diane Brooks',
      'I want marketing and promotion for my published business book on Amazon KDP',
      'Boosting online sales, video trailers, and building my author brand',
      'My budget is around $5,000',
    ],
    evaluate: (logs) => {
      const goalsAsk = logs[2];
      const budgetAsk = logs[3];
      const detailsAndInvite = logs[4];
      return [
        {
          ok: detailsAndInvite.serviceTrack === 'MARKETING_DISTRIBUTION',
          label: 'Keeps MARKETING_DISTRIBUTION across Marketing-Only flow',
          detail: `${detailsAndInvite.serviceTrack}`,
        },
        {
          ok: /\b(goals?|achieve|visibility|sales|brand)\b/i.test(goalsAsk.ai),
          label: 'Asks marketing goals after book & platform info',
          detail: goalsAsk.ai.slice(0, 140),
        },
        {
          ok: /\bbudget\b/i.test(budgetAsk.ai),
          label: 'Asks marketing budget after goals',
          detail: budgetAsk.ai.slice(0, 140),
        },
        {
          ok:
            !MKT_TIER_PRICE_REGEX.test(detailsAndInvite.ai) &&
            /\b(call|specialist)\b/i.test(detailsAndInvite.ai) &&
            /\b(email|phone)\b/i.test(detailsAndInvite.ai),
          label: 'After goals + $5,000 budget: offers the Senior Marketing Specialist call BEFORE any price (zero bundle prices)',
          detail: detailsAndInvite.ai.slice(0, 180),
        },
      ];
    },
  },
  {
    id: 'MKT-5',
    title: 'Completed 180-Page Publishing Manuscript Without Marketing stays PUBLISHING',
    turns: [
      'First-Time Author',
      'Rachel',
      'I finished my 180-page romance novel in Microsoft Word and only need editing, cover design, and publishing',
    ],
    evaluate: (logs) => {
      const last = logs[logs.length - 1];
      return [
        {
          ok: last.serviceTrack === 'PUBLISHING' && !/silver marketing|gold marketing|knowledge panel/i.test(last.ai),
          label: 'Stays strictly on PUBLISHING with zero Marketing bundle bleed',
          detail: `${last.serviceTrack} (${last.stage})`,
        },
      ];
    },
  },
  {
    id: 'MKT-6',
    title: 'First-Time Author Needing BOTH Marketing + Publishing -> Publishing Qs + Marketing Assurance -> Call Invite',
    turns: [
      'First-Time Author',
      'I am looking for agency who look at marketing and publishing of book',
      'It is a finished 180-page thriller manuscript in Word, needs editing and cover design',
    ],
    evaluate: (logs) => {
      const t2 = logs[1];
      const last = logs[2];
      const allAskedCurrentPlatform = logs.some((l) => /currently published on|which platform\(s\) is it currently/i.test(l.ai));
      const reAskedName = /may i (?:know|have) your name/i.test(t2.ai);
      return [
        {
          ok: t2.serviceTrack === 'MARKETING_DISTRIBUTION' && !reAskedName,
          label: 'Routes First-Time Marketing+Publishing to MARKETING_DISTRIBUTION without re-asking name',
          detail: `${t2.serviceTrack} (${t2.stage})`,
        },
        {
          ok: !allAskedCurrentPlatform && /genre|topic|finished|progress|idea/i.test(t2.ai),
          label: 'NEVER asks "currently published on"; asks publishing book genre & manuscript stage first',
          detail: t2.ai.slice(0, 160),
        },
        {
          ok:
            /marketing/i.test(last.ai) &&
            /\b(call|specialist|email|phone|time)\b/i.test(last.ai) &&
            !/currently published on/i.test(last.ai),
          label: 'Assures marketing is covered alongside publishing and invites on call for full details',
          detail: last.ai.slice(0, 180),
        },
      ];
    },
  },
  {
    id: 'MKT-7',
    title: "Khizar's Exact Transcript (Typo 'publshing' + 'yes manuscript is ready' -> Publishing Qs + Marketing Assurance -> Call Invite)",
    turns: [
      'I need marketing and publshing for my book',
      'Khizar ali',
      'yes manuscript is ready',
      "It's a business book",
      'Around 160 pages, I will need editing and cover design',
    ],
    evaluate: (logs) => {
      const afterName = logs[1];
      const afterReady = logs[2];
      const afterGenre = logs[3];
      const afterPages = logs[4];
      const askedCurrentPlatform = logs.some((l) => /currently published on|already live on any platforms|which platform\(s\) is it currently/i.test(l.ai));
      const dumpedTiersEarly = /6-month growth|12-month bestseller/i.test(afterReady.ai);
      return [
        {
          ok: !askedCurrentPlatform,
          label: 'Handles "publshing" typo cleanly and NEVER asks if already published/live on platforms',
          detail: afterName.ai.slice(0, 150),
        },
        {
          ok: !dumpedTiersEarly && /genre|topic|about/i.test(afterReady.ai),
          label: 'After "yes manuscript is ready", asks genre/topic instead of jumping to marketing tiers',
          detail: afterReady.ai.slice(0, 150),
        },
        {
          ok: /pages|editing|cover/i.test(afterGenre.ai),
          label: 'After genre, asks page count & editing/cover/formatting (publishing question)',
          detail: afterGenre.ai.slice(0, 150),
        },
        {
          ok: /marketing/i.test(afterPages.ai) && /\b(call|specialist|email|phone|time)\b/i.test(afterPages.ai),
          label: 'After publishing details, assures marketing coverage and invites on call for full details',
          detail: afterPages.ai.slice(0, 180),
        },
      ];
    },
  },
  {
    id: 'MKT-8',
    title: 'Call-First: visitor DECLINES the call -> keep chatting (no price, no Publishing Plans) -> price only after email',
    turns: [
      'Published Author',
      'Diane Brooks',
      'I want marketing for my published business book on Amazon KDP',
      'Boosting online sales and building my author brand',
      'My budget is around $5,000',
      "No, I don't want a call, I'd rather chat here",
      'My email is diane.brooks.mkt@example.com',
    ],
    evaluate: (logs) => {
      const callOffer = logs[4];
      const afterDecline = logs[5];
      const afterEmail = logs[6];
      return [
        {
          ok: !MKT_TIER_PRICE_REGEX.test(callOffer.ai) && /\b(call|specialist)\b/i.test(callOffer.ai),
          label: 'Call offered first with zero bundle prices',
          detail: callOffer.ai.slice(0, 160),
        },
        {
          ok:
            !MKT_TIER_PRICE_REGEX.test(afterDecline.ai) &&
            !PUBLISHING_PLAN_LEAK_REGEX.test(afterDecline.ai) &&
            /\?/.test(afterDecline.ai) &&
            afterDecline.serviceTrack === 'MARKETING_DISTRIBUTION',
          label: 'After decline: stays on Marketing, no price, no Publishing Plan leak, asks ONE follow-up question',
          detail: afterDecline.ai.slice(0, 180),
        },
        {
          ok: /\$4,?000\b/.test(afterEmail.ai) && /\$6,?000\b/.test(afterEmail.ai),
          label: 'After email is captured: shares the matched Silver range ($4,000-$6,000)',
          detail: afterEmail.ai.slice(0, 180),
        },
      ];
    },
  },
  {
    id: 'MKT-9',
    title: "Live Transcript Replay ($300 budget): call offered first, zero prices, zero payment-plan claims",
    turns: [
      'Published Author',
      'Kashif ali',
      'I am looking for marketing services',
      'my book is published',
      'it a history book and published on amazon',
      'building visibility, boosting sales these are my goals',
      'not exact in my mind but i have 300$ after my bills',
    ],
    evaluate: (logs) => {
      const last = logs[logs.length - 1];
      return [
        {
          ok: last.serviceTrack === 'MARKETING_DISTRIBUTION',
          label: 'Stays on MARKETING_DISTRIBUTION',
          detail: `${last.serviceTrack} (${last.stage})`,
        },
        {
          ok:
            !MKT_TIER_PRICE_REGEX.test(last.ai) &&
            /\b(call|specialist)\b/i.test(last.ai) &&
            /\b(email|phone)\b/i.test(last.ai),
          label: 'After the $300 budget: invites on a call, no bundle price, no "$100 down"/installment claims',
          detail: last.ai.slice(0, 200),
        },
      ];
    },
  },
  {
    id: 'MKT-10',
    title: 'Call-First price ladder: 1st "how much?" -> call offer (no price), 2nd ask -> exact Silver range',
    turns: [
      'Published Author',
      'Diane Brooks',
      'I want marketing for my published business book on Amazon KDP',
      'Boosting online sales and building my author brand',
      'My budget is around $5,000',
      'How much will it cost?',
      'Just tell me the price please',
    ],
    evaluate: (logs) => {
      const firstAsk = logs[5];
      const secondAsk = logs[6];
      return [
        {
          ok: !MKT_TIER_PRICE_REGEX.test(firstAsk.ai) && /\b(call|specialist)\b/i.test(firstAsk.ai),
          label: '1st "how much?" -> call offer with zero bundle prices',
          detail: firstAsk.ai.slice(0, 180),
        },
        {
          ok: /\$4,?000\b/.test(secondAsk.ai) && /\$6,?000\b/.test(secondAsk.ai),
          label: '2nd insistence -> exact Silver range ($4,000-$6,000)',
          detail: secondAsk.ai.slice(0, 180),
        },
      ];
    },
  },
];

async function runScenario(spec: MktScenario) {
  const sessionId = `eval_mkt_${spec.id.toLowerCase()}_${Date.now()}`;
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
    console.log(`\nMARKETING CHAT EVAL SCORE: ${passed}/${total} assertions passed.`);
    if (passed < total) process.exitCode = 1;
  } finally {
    await ChatLogModel.deleteMany({ senderPsid: { $in: createdSessionIds } }).catch(() => {});
    await LeadModel.deleteMany({ email: /\.mkt@example\.com$/i }).catch(() => {});
  }
  process.exit(process.exitCode || 0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
