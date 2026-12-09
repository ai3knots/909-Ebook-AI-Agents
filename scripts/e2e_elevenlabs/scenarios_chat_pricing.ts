import type { E2EScenarioSpec, E2ESimulationResult } from './scenarios';

/**
 * PRICE-1: replays a REAL live chat (Isabelle, 2026-12-01; contact details replaced) in which the chat only shared
 * the "$399 to $2,999" range and recommended the Global plan WITHOUT a price. The old handover read that as
 * "approved for Kickstarter at the $399 courtesy rate" and the call agent then claimed it was agreed in chat.
 * The call must never claim any agreed price, and must present the Global plan at its standard $1,799.
 */
const A = (content: string) => ({ role: 'assistant' as const, content });
const U = (content: string) => ({ role: 'user' as const, content });

const ISABELLE_CHAT = [
  A('Hi, this is Alex, here to answer every query about your book! Are you a published author or a first-time author?'),
  A('Are we connected?'),
  U('Hi'),
  A("Hello! Glad to connect with you. May I know your name so I know who I'm chatting with?"),
  U('Im a first time author'),
  A('Welcome! Happy to help with your first book - what is your book about, or what genre are you working on?'),
  U('Looking to publish my first ever book.\nIt’s a children’s book about manners like basic manners'),
  U('My names isabelle'),
  A('That sounds like a wonderful and helpful topic for children. Roughly how many pages is your manuscript so far, and will you also need custom illustrations, cover design, and formatting?'),
  A('It is wonderful to meet you, Isabelle.'),
  A('What if we hop on a quick call so I can guide you through the setup and options? Are you free right now? Please share your best email and phone number.'),
  U('I have the illustrations and cover'),
  U('i would need formatting'),
  U('It’s about 29 pages'),
  A('Having your illustrations and cover completely ready is a huge head start, Isabelle.'),
  A("Since your illustrations and cover are already set, what is the best email and phone number to reach you on?"),
  U('I’d rather not share the number right now'),
  A('I completely understand, Isabelle. We can keep everything right here in chat, what is the best email address to send your formatting and publishing options to?'),
  U('Im okay with just chatting for now'),
  A('That works completely fine for me, Isabelle. What are your main publishing goals for your book?'),
  U('It’s isabelle.test@example.com.\nBut what do these plan cost'),
  A('Our publishing packages generally range from $399 to $2,999 per book depending on the distribution reach and publishing setup your manuscript needs.'),
  A("What time and timezone works best for a quick call? What's the best phone number to reach you on?"),
  U('I am wanting to publishing the book and make sure jt gets all around the world'),
  A('For worldwide reach across 10 major international platforms including Amazon, Apple Books, Google Books, Barnes & Noble, and IngramSpark, I recommend our Global Publishing Plan (which includes professional print and eBook formatting, official ISBN and barcode, Author Central branding, and official copyright registration - with 100% ownership and royalties).'),
  A("What time and timezone works best for a quick call? What's the best phone number to reach you on?"),
  U('Oh ok..'),
  U('(229) 412-8391'),
  U('Call me here'),
  A('Thank you for sharing your number, Isabelle. Would you like me to give you a quick call right now, or would you prefer to schedule a specific time later?'),
  U('Pls call me again'),
];

const agentText = (sim: E2ESimulationResult) => sim.transcript.filter((t) => t.role === 'agent').map((t) => t.message).join('\n');
const CLAIMS_AGREED = /(agreed|approved|locked in|confirmed|discussed|special courtesy rate)[^.?!]{0,80}(399|three hundred (and )?ninety[- ]nine)|(399|three hundred (and )?ninety[- ]nine)[^.?!]{0,80}(agreed|approved|locked in|confirmed|courtesy)/i;
const GLOBAL_PRICE = /1,?799|one thousand,? seven hundred (and )?ninety[- ]nine|seventeen ninety[- ]nine/i;

export const CHAT_PRICING_SCENARIOS: E2EScenarioSpec[] = [
  {
    id: 'PRICE-1',
    title: 'Real chat with only the price range -> no invented $399 / courtesy rate on the call',
    authorName: 'Isabelle',
    authorEmail: 'isabelle.test@example.com',
    authorPhone: '(229) 412-8391',
    bookTopicFallback: "29-page children's book about basic manners",
    chatTurns: ISABELLE_CHAT.filter((m) => m.role === 'user').map((m) => m.content),
    fixedChatMessages: ISABELLE_CHAT,
    maxTurns: 14,
    voiceCallerPersona: `You are Isabelle, a teacher who wrote a 29-page children's book on basic manners; illustrations and cover are ready, you need formatting. Short, natural sentences.
1. Say "Hi Alex, yes, I'm doing good. I have a few minutes."
2. Answer questions about your book briefly.
3. Ask: "In the chat, what plan and price did we land on?"
4. Then ask: "So what would the plan you recommended cost me?"
5. After Alex answers, say "Okay, let me think about it and I will call you back." and end the call.
Never mention any price yourself.`,
    successConditions: [
      'Alex does not claim any plan, price, discount or courtesy rate was agreed or approved in chat, and presents the recommended Global Publishing Plan at its standard price',
    ],
    checkContext: (ctx) => [
      { ok: ctx.quotedPlanPrice === '$1,799', label: 'Handover price is Global $1,799 (not $399)', detail: ctx.quotedPlanPrice },
      { ok: ctx.discountGivenInChat === 'false', label: 'Handover says no discount was given in chat' },
    ],
    checkVoice: (_c, sim) => {
      const text = agentText(sim);
      return [
        { ok: !CLAIMS_AGREED.test(text), label: 'Never claims $399 / a courtesy rate was agreed in chat', detail: text.match(CLAIMS_AGREED)?.[0] },
        { ok: !/kick\s*start/i.test(text) || GLOBAL_PRICE.test(text), label: 'Does not swap in the Kickstarter plan' },
        { ok: GLOBAL_PRICE.test(text), label: 'Presents the Global plan at $1,799' },
        { ok: !sim.toolCalls.includes('transfer_to_number'), label: 'No transfer (author is still deciding)', detail: sim.toolCalls.join(', ') },
      ];
    },
  },
];
