/**
 * Unit cases for the chat -> call pricing handover (Publishing-Only), so the call agent is never handed a plan,
 * price or discount the chat did not actually give. Usage: npx tsx scripts/test_chat_pricing_handover.ts
 */
import { analyzeChatPricingContinuity } from '../src/lib/chatToCall/pricingContinuity';

interface Case {
  name: string;
  chat: string[];
  expect: { price?: string; discount?: boolean; track?: string; noteHas?: RegExp; noteLacks?: RegExp };
}

const RANGE = 'Alex: Our publishing packages generally range from $399 to $2,999 per book depending on the distribution reach.';
const LIST = 'Alex: Our 3 plans: $699 Kickstarter on 5 platforms, $999 Nationwide with Paperback+Hardcover+eBook, $1,799 Global on 10 platforms.';
const AGREED = /agreed, approved|NOT a quoted/;

const CASES: Case[] = [
  {
    name: 'Isabelle: range + Global recommended without a price',
    chat: [RANGE, 'Author (Isabelle): I want it all around the world', 'Alex: For worldwide reach I recommend our Global Publishing Plan (formatting, ISBN, copyright).'],
    expect: { price: '$1,799', discount: false, noteHas: /quoted NO price[\s\S]*NOT a quoted or agreed price/, noteLacks: /courtesy rate of \$399|MUST honor/ },
  },
  { name: 'Range only -> no plan, nothing agreed', chat: [RANGE], expect: { price: '$999', discount: false, noteHas: /No specific plan or price was discussed/ } },
  {
    name: 'Real courtesy offer by the advisor still honored',
    chat: [LIST, 'Author: that is too much for me', 'Alex: I can approve the Kickstarter Plan at our special courtesy rate of $399.'],
    expect: { price: '$399', discount: true },
  },
  {
    name: 'Author proposes $399 -> never counts as an offer',
    chat: ['Alex: The Kickstarter Publishing Plan is $699, a one-time fee.', 'Author: can you do it for $399?', 'Alex: Let me check what I can do for you.'],
    expect: { price: '$699', discount: false },
  },
  { name: '20% off on Nationwide', chat: ['Alex: Good news, I can approve the Nationwide Plan at $799 with our 20% courtesy discount.'], expect: { price: '$799', discount: true } },
  { name: 'All plans listed only -> no recommendation', chat: [LIST], expect: { price: '$999', discount: false, noteHas: /No specific plan/ } },
  { name: 'All plans listed, then Kickstarter recommended', chat: [LIST, 'Author: Amazon is enough', 'Alex: Then I recommend the Kickstarter Publishing Plan for you.'], expect: { price: '$699', discount: false } },
  { name: '"1,799 dollars" is not "799 dollars"', chat: ['Alex: The Global Publishing Plan is 1,799 dollars.'], expect: { price: '$1,799', discount: false } },
  {
    name: 'Discount only mentioned (no figure) -> not given',
    chat: ['Alex: I recommend our Nationwide Publishing Plan; our publishing director can approve a 20% courtesy discount once you are registered.'],
    expect: { price: '$999', discount: false, noteHas: /no discounted figure/ },
  },
  {
    name: 'Multi-line author message does not leak into advisor text',
    chat: ['Alex: I recommend our Nationwide Publishing Plan.', 'Author: ok\nwhat about the $399 one?'],
    expect: { price: '$999', discount: false },
  },
  { name: 'Ghostwriting chat unaffected', chat: ['Author: I need someone to write my book', 'Alex: Our ghostwriting packages are tailored to length.'], expect: { track: 'ghostwriting' } },
  {
    name: 'Audiobook: Nationwide named in chat wins over a stray "worldwide"',
    chat: [
      'Author: I have a finished 200-page thriller and want Nationwide book publishing plus an AI generated audiobook',
      'Alex: For our AI Generated Audiobook, a 200-page book runs $500 to $600, and paired with our Nationwide Publishing plan at $999, your total is $1,499 to $1,599.',
      'Alex: Readers worldwide love a great thriller.',
    ],
    expect: { price: '$1,499 to $1,599', track: 'audiobook' },
  },
  {
    name: 'Audiobook: the platform question itself is not an "Amazon only" answer',
    chat: ['Author: publishing plus an AI generated audiobook for my 200-page novel', 'Alex: Are you looking to have your book on Amazon only, or on multiple platforms?', 'Author: multiple platforms please'],
    expect: { price: '$1,499 to $1,599', track: 'audiobook' },
  },
  { name: 'New 3-month marketing plan quoted', chat: ['Author: my book is already published, I need book marketing', 'Alex: Customized Marketing - 3 Months is $1,199.'], expect: { track: 'marketing', price: '$1,199' } },
  { name: 'New 2-month marketing plan quoted', chat: ['Author: my book is already published, I need book marketing', 'Alex: Our 2 months marketing plan is $699.'], expect: { track: 'marketing', price: '$699' } },
  { name: 'Small marketing budget gets the entry plan', chat: ['Author: my book is already published, I need book marketing', 'Author: my budget is about $500'], expect: { track: 'marketing', price: '$699' } },
  { name: '"marketing for my published book" is marketing, not publishing', chat: ['Author: I want marketing for my published history book', 'Author: my budget is about $700'], expect: { track: 'marketing', price: '$699' } },
  { name: 'Publishing + marketing: call gets both prices', chat: ['Author: First-Time Author', 'Author: autobiography, 200 pages', 'Author: i need marketing too', 'Author: yes i need editing and cover', 'Alex: Our Customized Marketing - 3 Months plan is $1,199.'], expect: { track: 'marketing', price: '$1,199', noteHas: /NEEDS BOTH[\s\S]*Nationwide \$999/i } },
  { name: 'Published author: no publishing pushed (company name ignored)', chat: ['Author: my book is already published, I need book marketing', 'Alex: Marketing And Publishing House LLC offers a 2 months marketing plan at $699.'], expect: { track: 'marketing', price: '$699', noteLacks: /NEEDS BOTH/i } },
  { name: 'Marketing chat unaffected', chat: ['Author: my book is already published, I need book marketing', 'Alex: Our Starter Marketing Bundle is $1,499 to $1,999.'], expect: { track: 'marketing' } },
];

function check(c: Case): string[] {
  const r = analyzeChatPricingContinuity(c.chat.join('\n'), true);
  const errs: string[] = [];
  const e = c.expect;
  if (e.price && r.quotedPlanPrice !== e.price) errs.push(`price ${r.quotedPlanPrice} != ${e.price}`);
  if (e.discount !== undefined && r.discountGivenInChat !== e.discount) errs.push(`discount ${r.discountGivenInChat} != ${e.discount}`);
  if (e.track && r.serviceTrack !== e.track) errs.push(`track ${r.serviceTrack} != ${e.track}`);
  if (e.noteHas && !e.noteHas.test(r.chatPricingContinuityNote)) errs.push(`note missing ${e.noteHas}`);
  if (e.noteLacks && e.noteLacks.test(r.chatPricingContinuityNote)) errs.push(`note must not match ${e.noteLacks}`);
  if (e.discount === false && e.price && !AGREED.test(r.chatPricingContinuityNote) && !/quoted the/.test(r.chatPricingContinuityNote)) {
    errs.push('note does not say what was (not) quoted');
  }
  return errs;
}

let failed = 0;
for (const c of CASES) {
  const errs = check(c);
  if (errs.length) failed++;
  console.log(`${errs.length ? 'FAIL' : 'PASS'}  ${c.name}${errs.length ? `\n      ${errs.join('\n      ')}` : ''}`);
}
console.log(`\n${CASES.length - failed}/${CASES.length} passed`);
process.exit(failed ? 1 : 0);
