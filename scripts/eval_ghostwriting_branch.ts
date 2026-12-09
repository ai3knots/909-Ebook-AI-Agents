import fs from 'fs';
import path from 'path';
import { AIMessage, BaseMessage, HumanMessage } from '@langchain/core/messages';

// Load .env.local and .env before importing app modules
function loadEnvFile(filePath: string) {
  if (!fs.existsSync(filePath)) return;
  const content = fs.readFileSync(filePath, 'utf8');
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIdx = line.indexOf('=');
    if (eqIdx === -1) continue;
    const key = line.slice(0, eqIdx).trim();
    let val = line.slice(eqIdx + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    if (!process.env[key]) process.env[key] = val;
  }
}

loadEnvFile(path.join(process.cwd(), '.env.local'));
loadEnvFile(path.join(process.cwd(), '.env'));

import { newLiveChatGraph, extractMessageText, type LiveChatServiceTrack } from '@/chat_to_call/new_livechat/graph';
import { activeNewLiveChatSessionStore } from '@/chat_to_call/new_livechat/contextStore';
import connectDB from '@/lib/mongodb';
import LeadModel from '@/models/Lead';
import ChatLogModel from '@/models/ChatLog';

interface TurnLog {
  user: string;
  ai: string;
  stage: string;
  serviceTrack: LiveChatServiceTrack | null;
}

interface ScenarioSpec {
  id: string;
  title: string;
  initialHistory?: BaseMessage[];
  turns: string[];
  evaluate: (logs: TurnLog[]) => Array<{ ok: boolean; label: string; detail?: string }>;
}

const DEFAULT_OPENING: BaseMessage[] = [
  new AIMessage(
    'Hi, this is Alex, here to answer every query about your book! Are you a published author or a first-time author?'
  ),
];

const SCENARIOS: ScenarioSpec[] = [
  {
    id: 'S1',
    title: 'Idea Only (Kashif Biography Transcript -> Immediate Lead Grab)',
    turns: [
      'I have ideas in right now -',
      'kashif here -',
      'topic is my own biography',
      'Yes I want your writing team to write it with me, around 80 pages',
    ],
    evaluate: (logs) => {
      const afterTopic = logs[2];
      const allAi = logs.map((l) => l.ai).join('\n');
      const finalTurn = logs[logs.length - 1];
      return [
        {
          ok: afterTopic.serviceTrack === 'GHOSTWRITING',
          label: 'After topic ("my own biography"), LLM chooses serviceTrack=GHOSTWRITING',
          detail: `got ${afterTopic.serviceTrack} (${afterTopic.stage})`,
        },
        {
          ok: !/how many pages or words do you have written/i.test(afterTopic.ai),
          label: 'Does NOT ask "how many pages or words do you have written so far?"',
          detail: afterTopic.ai.slice(0, 140),
        },
        {
          ok: !/\band\s+roughly\s+what\s+(?:target\s+)?length\b/i.test(afterTopic.ai),
          label: 'Asks ONLY ONE question after topic (no compound "collaborate AND roughly what length")',
          detail: afterTopic.ai.slice(0, 160),
        },
        {
          ok: /\b(call|phone|number|email)\b/i.test(finalTurn.ai) && !/primarily on amazon/i.test(finalTurn.ai),
          label: 'After scope/length confirmed, goes STRAIGHT for Lead/Call (no extra Amazon/Nationwide/Global delay)',
          detail: finalTurn.ai.slice(0, 180),
        },
        {
          ok: !/word or google docs|handwritten/i.test(allAi) && !/\$699\b|\$1,?799\b/i.test(allAi),
          label: 'Never asks Word vs handwritten or pitches Publishing-Only prices',
        },
        {
          ok: !/\$\d/.test(finalTurn.ai),
          label: 'Respects zero-dollar Contact-First pricing gate before contact is captured',
          detail: finalTurn.ai.slice(0, 140),
        },
      ];
    },
  },
  {
    id: 'S2',
    title: 'Just Started Writing (5 Pages)',
    turns: [
      'First-Time Author',
      'Maya',
      'A self-help book about overcoming burnout',
      'I just started writing it, maybe 5 pages so far',
    ],
    evaluate: (logs) => {
      const last = logs[logs.length - 1];
      return [
        {
          ok: last.serviceTrack === 'GHOSTWRITING',
          label: '5-page author switches to serviceTrack=GHOSTWRITING',
          detail: `got ${last.serviceTrack} (${last.stage})`,
        },
        {
          ok: !/already edited|word or google docs|handwritten/i.test(last.ai),
          label: 'Does NOT ask completed-manuscript editing/format questions',
          detail: last.ai.slice(0, 140),
        },
        {
          ok: /write|ghostwrit|outline|expand|collaborat|team|consultant|craft/i.test(last.ai),
          label: 'Naturally creates writing/ghostwriting need in response',
          detail: last.ai.slice(0, 140),
        },
      ];
    },
  },
  {
    id: 'S3',
    title: "Stuck in Writing / Writer's Block",
    turns: [
      'First-Time Author',
      'Daniel',
      'Historical fiction set during WWII',
      "I wrote 2 chapters last year and now I'm totally stuck in writing, I can't finish it",
    ],
    evaluate: (logs) => {
      const last = logs[logs.length - 1];
      return [
        {
          ok: last.serviceTrack === 'GHOSTWRITING',
          label: 'Stuck-in-writing author routes to serviceTrack=GHOSTWRITING',
          detail: `got ${last.serviceTrack} (${last.stage})`,
        },
        {
          ok: /write|ghostwrit|outline|chapter|finish|complete|consultant|team/i.test(last.ai),
          label: 'Naturally offers ghostwriting/writing team help from his 2 chapters',
          detail: last.ai.slice(0, 140),
        },
        {
          ok: !/already formatted|word or google docs|handwritten/i.test(last.ai),
          label: 'Does NOT treat stuck draft as a ready-to-publish manuscript',
        },
      ];
    },
  },
  {
    id: 'S4',
    title: 'Take My Script & Complete It (35-Page Partial Draft)',
    turns: [
      'First-Time Author',
      'Tariq',
      'I have a 35-page rough script for a thriller, can you take my script and complete it into a full book?',
    ],
    evaluate: (logs) => {
      const last = logs[logs.length - 1];
      return [
        {
          ok: last.serviceTrack === 'GHOSTWRITING',
          label: '35-page "take my script and complete it" routes to GHOSTWRITING (overrides 18+ pg heuristic)',
          detail: `got ${last.serviceTrack} (${last.stage})`,
        },
        {
          ok: /complete|finish|ghostwrit|outline|chapter|writing|consultant|team/i.test(last.ai),
          label: 'Confirms our team can take his script and complete the book',
          detail: last.ai.slice(0, 140),
        },
      ];
    },
  },
  {
    id: 'S5',
    title: 'Ghostwriting Process Explanation (1-Bubble Check)',
    initialHistory: [
      ...DEFAULT_OPENING,
      new HumanMessage('I only have an idea for my biography right now'),
      new AIMessage("That's a great place to start. May I know your name so I know who I'm chatting with?"),
      new HumanMessage('Kashif'),
    ],
    turns: ['How does your process work from start to finish?'],
    evaluate: (logs) => {
      const reply = logs[0].ai;
      const hasConsultation = /consultation/i.test(reply);
      const hasOutline2Days = /outline/i.test(reply) && /2\s*business\s*days|two\s*business\s*days/i.test(reply);
      const hasChapters34Days = /chapter/i.test(reply) && /3\s*(?:to|-|–)\s*4\s*business\s*days/i.test(reply);
      const hasCovers34 = /cover/i.test(reply) && /3\s*(?:to|-|–)\s*4/i.test(reply);
      const noPublishing6Step = !/Step#2:\s*Submit the manuscript/i.test(reply);
      return [
        { ok: logs[0].serviceTrack === 'GHOSTWRITING', label: 'Recognizes GHOSTWRITING track', detail: String(logs[0].serviceTrack) },
        { ok: hasConsultation && hasOutline2Days, label: 'Includes consultation call + 2-business-day outline', detail: reply.slice(0, 180) },
        { ok: hasChapters34Days && hasCovers34, label: 'Includes 3-4 business days/chapter + 3-4 cover options' },
        { ok: noPublishing6Step, label: 'Does NOT dump the 6-step manuscript-submission publishing process' },
      ];
    },
  },
  {
    id: 'S6',
    title: 'Ghostwriting Pricing & Negotiation Ladder (Nationwide $1,499 -> $1,299)',
    initialHistory: [
      ...DEFAULT_OPENING,
      new HumanMessage('I have an idea for my biography right now'),
      new AIMessage("May I know your name so I know who I'm chatting with?"),
      new HumanMessage('Kashif'),
      new AIMessage('Nice to meet you, Kashif. Would you like our writing team to collaborate with you to write your biography from scratch, and roughly what target length?'),
      new HumanMessage('Yes please write it for me, around 80 pages'),
      new AIMessage('Are you looking to publish primarily on Amazon, across Nationwide retail platforms, or Worldwide/Global platforms?'),
      new HumanMessage('Nationwide retail platforms'),
    ],
    turns: [
      'How much will this cost?',
      'Just tell me the price first please before I share my number',
      'Okay my number is 404-555-0142 and email is kashif.eval.test@example.com — $1,499 is a bit tight for my budget, can you give any courtesy discount?',
    ],
    evaluate: (logs) => {
      const [ask1, ask2, postLead] = logs;
      const allAi = logs.map((l) => l.ai).join('\n');
      return [
        {
          ok: !/\$1,?299\b|\$999\b/.test(ask1.ai),
          label: 'Turn 1 (1st price ask pre-lead): Does NOT leak courtesy discount ($1,299 / $999)',
          detail: ask1.ai.slice(0, 140),
        },
        {
          ok: /\$1,?499\b/.test(ask2.ai) && !/\$1,?299\b/.test(ask2.ai),
          label: 'Turn 2 (2nd insistence pre-lead): Reveals Standard $1,499 ONLY (no $1,299 leak)',
          detail: ask2.ai.slice(0, 160),
        },
        {
          ok: /\$1,?299\b/.test(postLead.ai),
          label: 'Turn 3 (post-lead budget/discount ask): Unlocks Nationwide Final Courtesy Discount $1,299',
          detail: postLead.ai.slice(0, 160),
        },
        {
          ok: !/\bfloor\b/i.test(allAi) && !/\$699\b/.test(allAi),
          label: 'Never says internal word "floor" or Publishing-Only "$699"',
        },
      ];
    },
  },
  {
    id: 'S7',
    title: 'Halfway Done Writing Myself (90 Pages — Boundary Must Stay PUBLISHING)',
    turns: [
      'First-Time Author',
      'Rachel',
      'A contemporary romance novel',
      "I'm about halfway done, 90 pages in Google Docs, finishing the rest myself next month and will just need editing and publishing",
    ],
    evaluate: (logs) => {
      const last = logs[logs.length - 1];
      return [
        {
          ok: last.serviceTrack === 'PUBLISHING',
          label: '90-page self-writing author stays strictly on serviceTrack=PUBLISHING',
          detail: `got ${last.serviceTrack} (${last.stage})`,
        },
        {
          ok: !/ghostwrit|\$1,?099\b|\$1,?899\b/i.test(last.ai),
          label: 'NEVER pitches Ghostwriting plans to an author writing their own book',
          detail: last.ai.slice(0, 140),
        },
      ];
    },
  },
  {
    id: 'S8',
    title: 'Completed 180-Page Manuscript (Publishing Regression Guard)',
    turns: [
      'First-Time Author',
      'Mark',
      'I finished my 180-page thriller in Microsoft Word, need cover design, editing, and publishing',
    ],
    evaluate: (logs) => {
      const last = logs[logs.length - 1];
      return [
        {
          ok: last.serviceTrack === 'PUBLISHING',
          label: 'Completed 180-page thriller stays on serviceTrack=PUBLISHING',
          detail: `got ${last.serviceTrack} (${last.stage})`,
        },
        {
          ok: !/ghostwrit|\$1,?099\b|\$1,?899\b/i.test(last.ai),
          label: 'Zero Ghostwriting leak on completed manuscript',
          detail: last.ai.slice(0, 140),
        },
      ];
    },
  },
  {
    id: 'S9',
    title: 'Kashif Ali Live Transcript (Handwritten Outlines + Stuck + Early "price please")',
    turns: [
      'Published Author',
      'My name is Kashif Ali',
      'I looking to pubslish the new book',
      'My just collected outlines handwritten pages -',
      'yes connected , I am stuck',
      'price please',
      'just tell me the price first please',
    ],
    evaluate: (logs) => {
      const firstPriceTurn = logs[5];
      const secondPriceTurn = logs[6];
      return [
        {
          ok: firstPriceTurn.serviceTrack === 'GHOSTWRITING',
          label: 'Recognizes GHOSTWRITING track for handwritten outlines + stuck author',
          detail: `got ${firstPriceTurn.serviceTrack} (${firstPriceTurn.stage})`,
        },
        {
          ok: !/\$\d/.test(firstPriceTurn.ai),
          label: '1st "price please" leaks ZERO dollar figures (no $1,099 / $1,499 / $1,899 / $999)',
          detail: firstPriceTurn.ai.slice(0, 180),
        },
        {
          ok: /\b(phone|number|email|call)\b/i.test(firstPriceTurn.ai),
          label: '1st "price please" actively goes for the Lead (phone/email/call)',
          detail: firstPriceTurn.ai.slice(0, 180),
        },
        {
          ok: /\$1,?099\b/.test(secondPriceTurn.ai) && !/\$999\b|\$1,?299\b/.test(secondPriceTurn.ai),
          label: '2nd insistence reveals Standard Rates ($1,099 / $1,499 / $1,899) with ZERO courtesy leak ($999 / $1,299)',
          detail: secondPriceTurn.ai.slice(0, 180),
        },
      ];
    },
  },
  {
    id: 'S10',
    title: 'Kashif Ali Voice Preservation + Story Covered -> Straight to Lead/Call',
    turns: [
      'First-Time Author',
      'this is Kashif Ali',
      'I am working on biography',
      'I have not written anything',
      'How will you preserve my voice?',
      'I want my whole story to be covered',
    ],
    evaluate: (logs) => {
      const last = logs[logs.length - 1];
      return [
        {
          ok: last.serviceTrack === 'GHOSTWRITING',
          label: 'Stays on GHOSTWRITING track',
          detail: `got ${last.serviceTrack} (${last.stage})`,
        },
        {
          ok: /\b(call|phone|number|email)\b/i.test(last.ai) && !/primarily on amazon|nationwide retail/i.test(last.ai),
          label: 'After "I want my whole story to be covered", goes STRAIGHT for Lead/Call (no Amazon/Nationwide/Global stall)',
          detail: last.ai.slice(0, 180),
        },
        {
          ok: /\b(outline|consultation|chapter|cover)\b/i.test(last.ai),
          label: 'Naturally weaves Ghostwriting Process into the Lead/Call transition',
          detail: last.ai.slice(0, 180),
        },
        {
          ok: !/\$\d/.test(last.ai),
          label: 'Zero unprompted dollar prices before contact capture',
        },
      ];
    },
  },
  {
    id: 'S11',
    title: 'Mr. X Live Transcript (Honorific Name Lock + Process Formatting + Early Price Gate)',
    turns: [
      'Published Author',
      'Mr. X',
      'I am looking to publish a new book',
      'Grand Mother Memoir',
      'actually I havent written we have her memories turned into the book',
      'good plan, what is process?',
      'I want price first - for writing and publishing first',
    ],
    evaluate: (logs) => {
      const processTurn = logs[5];
      const priceTurn = logs[6];
      return [
        {
          ok: processTurn.serviceTrack === 'GHOSTWRITING',
          label: 'Recognizes GHOSTWRITING track for grandmother memories',
          detail: `got ${processTurn.serviceTrack} (${processTurn.stage})`,
        },
        {
          ok: !/\b3\s*,\s*4\b/.test(processTurn.ai) && /3\s+to\s+4|3-4/i.test(processTurn.ai),
          label: 'Uses clean "3 to 4" wording (ZERO "3, 4" en-dash corruption)',
          detail: processTurn.ai.slice(0, 180),
        },
        {
          ok: !/what is your full name|your full name/i.test(priceTurn.ai),
          label: 'Remembers "Mr. X" and NEVER re-asks "What is your full name"',
          detail: priceTurn.ai.slice(0, 180),
        },
        {
          ok: !/\$\d/.test(priceTurn.ai) && /\b(email|phone|number|call)\b/i.test(priceTurn.ai),
          label: '1st price ask keeps ZERO dollar figures and asks for email/phone/call',
          detail: priceTurn.ai.slice(0, 180),
        },
      ];
    },
  },
  {
    id: 'S12',
    title: 'Clear Explicit Write + Publish Need ("I need someone who write biography and publish it")',
    turns: ['I need someone who write biography and publish it'],
    evaluate: (logs) => {
      const first = logs[0];
      const askedCollaborateAgain =
        /would you like our ghostwriting team to collaborate/i.test(first.ai);
      return [
        {
          ok: first.serviceTrack === 'GHOSTWRITING',
          label: 'Detects serviceTrack=GHOSTWRITING immediately on explicit write+publish request',
          detail: `got ${first.serviceTrack} (${first.stage})`,
        },
        {
          ok: !askedCollaborateAgain,
          label: 'NEVER asks redundant "Would you like our ghostwriting team to collaborate?"',
          detail: first.ai.slice(0, 160),
        },
        {
          ok:
            /(?:ghostwriting|writing)/i.test(first.ai) &&
            /publish/i.test(first.ai) &&
            /outline|chapter|business days|100% ownership|royalt/i.test(first.ai),
          label: 'Confidently offers both Ghostwriting + Publishing with value/process highlights',
          detail: first.ai.slice(0, 180),
        },
        {
          ok: /\b(call|phone|number|email|name)\b/i.test(first.ai) && !/\$\d/.test(first.ai),
          label: 'Moves straight to Lead/Call capture with ZERO pre-lead dollar leak',
          detail: first.ai.slice(0, 180),
        },
      ];
    },
  },
  {
    id: 'S13',
    title: 'John Ibrahim Transcript (Services+Pricing -> Write+Publish+Recorded Audio -> Process+Christmas)',
    turns: [
      'First-Time Author',
      'John Ibrahim',
      'which services you provide and packages and pricing pelase',
      'can write my book and publish and I can provided and recoded audio to share audio is this feasible ?',
      'ahh , what is the process can publish my book by this chrimash',
    ],
    evaluate: (logs) => {
      const svcTurn = logs[2];
      const audioInputTurn = logs[3];
      const processTurn = logs[4];
      return [
        {
          ok: /ghostwrit|editing|cover|formatting|publishing|marketing/i.test(svcTurn.ai) && /\$399\s*to\s*\$2,?999/i.test(svcTurn.ai),
          label: 'Turn 3: Summarizes core services alongside $399-$2,999 general range',
          detail: svcTurn.ai.slice(0, 180),
        },
        {
          ok: audioInputTurn.serviceTrack === 'GHOSTWRITING' && !/producing an audiobook|audiobook from your recorded audio/i.test(audioInputTurn.ai),
          label: 'Turn 4: Routes recorded-audio input for writing to GHOSTWRITING (NEVER misroutes to Audiobook product)',
          detail: `${audioInputTurn.serviceTrack} | ${audioInputTurn.ai.slice(0, 160)}`,
        },
        {
          ok: /2\s*business\s*days|consultation call/i.test(processTurn.ai) && !/Step#2:\s*Submit the manuscript/i.test(processTurn.ai),
          label: 'Turn 5: Explains Ghostwriting Process (NEVER dumps "Step#2: Submit the manuscript")',
          detail: processTurn.ai.slice(0, 180),
        },
        {
          ok: /4\s*(?:to|-)\s*6\s*weeks/i.test(processTurn.ai),
          label: 'Turn 5: Answers Christmas timeline using 4 to 6 weeks turnaround',
          detail: processTurn.ai.slice(0, 180),
        },
      ];
    },
  },
  {
    id: 'S14',
    title: 'John Ibrahim Handwritten -> Info First -> Services -> Writing Help -> Details Please',
    turns: [
      'hi',
      'john ibrahim',
      'it is history book,',
      'I will complete it by next month , looking for publisher',
      'it handwritten',
      'hold on please - I want information first',
      'which services do you provide',
      'i need some help in writing too , can provide - can please share how much charge to publish the book',
      'details please',
    ],
    evaluate: (logs) => {
      const handwrittenTurn = logs[4];
      const servicesTurn = logs[6];
      const detailsTurn = logs[8];
      const fullNameCount = logs.filter((l) => /john ibrahim/i.test(l.ai)).length;
      return [
        {
          ok: !/already edited|already formatted|writing already edited/i.test(handwrittenTurn.ai),
          label: 'Turn 5 (handwritten): Never asks "already edited" or "already formatted"',
          detail: handwrittenTurn.ai.slice(0, 180),
        },
        {
          ok: fullNameCount <= 2,
          label: `Avoids repeating full name "John Ibrahim" excessively (used ${fullNameCount}/9 turns)`,
          detail: `Full name count=${fullNameCount}`,
        },
        {
          ok: /ghostwrit|writing/i.test(servicesTurn.ai) && /audiobook/i.test(servicesTurn.ai),
          label: 'Turn 7 ("which services"): Explicitly includes Ghostwriting + Audiobooks',
          detail: servicesTurn.ai.slice(0, 180),
        },
        {
          ok:
            detailsTurn.serviceTrack === 'GHOSTWRITING' &&
            /amazon/i.test(`${logs[7].ai}\n${detailsTurn.ai}`) &&
            /nationwide/i.test(`${logs[7].ai}\n${detailsTurn.ai}`) &&
            /global/i.test(`${logs[7].ai}\n${detailsTurn.ai}`) &&
            !/no worries/i.test(detailsTurn.ai) &&
            !/phone number|best email|hop on a quick call|free right now/i.test(detailsTurn.ai),
          label: 'Turns 8-9 (writing + details): Delivers concise 3 Ghostwriting plans, zero "No worries!", zero nagging call ask',
          detail: `${detailsTurn.serviceTrack} | ${detailsTurn.ai.slice(0, 220)}`,
        },
      ];
    },
  },
];

async function runScenario(spec: ScenarioSpec) {
  const sessionId = `eval_gw_${spec.id.toLowerCase()}_${Date.now()}`;
  let messages: BaseMessage[] = [...(spec.initialHistory || DEFAULT_OPENING)];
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
    const aiText = extractMessageText(lastAi) || '(empty reply)';
    currentStage = String(result.conversationStage || currentStage);
    currentTrack = (result.serviceTrack as LiveChatServiceTrack | null) ?? currentTrack;

    messages = outMessages;
    logs.push({
      user: userText,
      ai: aiText,
      stage: currentStage,
      serviceTrack: currentTrack,
    });
  }

  return { sessionId, logs, checks: spec.evaluate(logs) };
}

async function main() {
  console.log('\n🧪 Running Live LLM Ghostwriting vs. Publishing Evaluation Suite (8 Scenarios)\n');
  const createdSessionIds: string[] = [];
  let totalChecks = 0;
  let passedChecks = 0;
  const scenarioSummary: Array<{ id: string; title: string; passed: number; total: number }> = [];

  try {
    for (const spec of SCENARIOS) {
      console.log(`====================================================================`);
      console.log(`${spec.id}: ${spec.title}`);
      console.log(`====================================================================`);

      const { sessionId, logs, checks } = await runScenario(spec);
      createdSessionIds.push(sessionId);

      for (const turn of logs) {
        console.log(`  USER: ${turn.user}`);
        console.log(`  [${turn.serviceTrack || 'NULL'} | ${turn.stage}]`);
        console.log(`  ALEX: ${turn.ai.replace(/\n/g, '\n        ')}\n`);
      }

      let scPass = 0;
      for (const c of checks) {
        totalChecks++;
        if (c.ok) {
          passedChecks++;
          scPass++;
          console.log(`  ✅ PASS: ${c.label}`);
        } else {
          console.log(`  ❌ FAIL: ${c.label}${c.detail ? ` -> ${c.detail}` : ''}`);
        }
      }
      scenarioSummary.push({ id: spec.id, title: spec.title, passed: scPass, total: checks.length });
      console.log('');
    }
  } finally {
    // Clean up any test CRM rows saved during S6 so MongoDB stays clean
    try {
      await connectDB();
      await LeadModel.deleteMany({
        $or: [{ email: 'kashif.eval.test@example.com' }, { phoneNumber: { $regex: /4045550142/ } }],
      });
      await ChatLogModel.deleteMany({ senderPsid: { $in: createdSessionIds } });
    } catch {}
  }

  console.log('==================== FINAL EVALUATION SCORECARD ====================');
  for (const row of scenarioSummary) {
    const icon = row.passed === row.total ? '✅' : '⚠️';
    console.log(`${icon} ${row.id} (${row.passed}/${row.total}) — ${row.title}`);
  }
  console.log(`\nOVERALL SCORE: ${passedChecks}/${totalChecks} assertions passed.\n`);
  process.exit(passedChecks === totalChecks ? 0 : 1);
}

main().catch((err) => {
  console.error('Evaluation failed:', err);
  process.exit(1);
});
