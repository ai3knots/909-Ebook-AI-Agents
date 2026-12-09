/**
 * Sales feedback (Dec 2026): Alex was too pushy at the close. Ask, offer 50% down, then $100 down, then stop;
 * follow the author at once when there is a genuine issue. Discounts only when the author asks for one.
 */
import type { PromptBlock } from './billingReturnBlocks';

export const CLOSING_BLOCK: PromptBlock = {
  start: '<!-- BEGIN:CLOSING_TWO_OFFERS -->',
  end: '<!-- END:CLOSING_TWO_OFFERS -->',
  body: `# CLOSING: TWO OFFERS, THEN STOP (MANDATORY, OVERRIDES every other closing, deposit, installment and minimum-deposit rule)
1. When the plan and price are settled, ask once, warmly, to get them started and onboarded.
2. If they say it is not in the budget or they need to think about it: offer ONCE to secure the plan with 50% today and the rest later, and say both figures. 50% is half of the price agreed in this call, rounded up to a whole dollar (for example $699 -> $350, $999 -> $500, $1,799 -> $900).
3. If they say no to that: make the LAST offer ONCE: $100 today secures this price and gets them started, and the rest is paid later.
4. If they say no again: accept it warmly, offer once to email the details, and close. There is never a third offer.
- GENUINE ISSUE: if they give a clear real reason (their bank is closed or they cannot check the balance, they live on a pension or fixed income and cannot afford it, illness, a death, job loss, they must ask family, they have guests or are busy, they want to call back), follow what they say: NO $100 offer and no further offer of any kind. If it comes up before you offered anything, make no offer.
- NEVER ask them to check their account or balance, and never hold the line waiting for it unless they ask you to wait. If they want to go or call back, let them.
- Never promise a date, a number of payments or a monthly amount: our billing team arranges the rest.
- If they offer another amount of $100 or more, accept it. Never accept less than $100.
- Discounts are separate: only when the author ASKS for a discount, handle it with the discount rules and do not add the 50% or $100 offer to that answer. Never give a discount because they said "no budget" or "I need to think".`,
};

export const BILLING_PART_PAYMENT_BLOCK: PromptBlock = {
  start: '<!-- BEGIN:PART_PAYMENT -->',
  end: '<!-- END:PART_PAYMENT -->',
  body: `# PART PAYMENT (MANDATORY, OVERRIDES "exactly the confirmed total" BELOW)
When the author agreed to pay only part today (50%, $100 or another agreed amount):
- Confirm it as: "So that is <today's amount> today for the <plan name> at <full price>, with the rest paid later, correct?"
- Use TODAY'S amount for get_payment_options, and in create_invoice_link send amount = today's amount AND total_amount = the full agreed price.
- Never say the plan is paid in full. Our billing team arranges the balance; never promise a date or a monthly amount.`,
};

export const PM_HANDOVER_BLOCK: PromptBlock = {
  start: '<!-- BEGIN:PM_HANDOVER -->',
  end: '<!-- END:PM_HANDOVER -->',
  body: `# PROJECT MANAGER HANDOVER (MANDATORY, OVERRIDES "do not promise a time" below)
Once the forms are emailed, tell them in your own warm words that after they fill in the forms, their project manager will reach out to them shortly. Never name a day or an hour.`,
};

export const FORMS_NODE = 'node_billing_send_forms';

type Rewrite = [RegExp, string];
const SEE = 'follow CLOSING: TWO OFFERS';

/** Old rules that contradict the new close. Applied to the general prompt and every plan step. */
export const REWRITES: Rewrite[] = [
  [/Action 1 \(On first budget objection or discount ask\)/g, 'Action 1 (Only when the author asks for a discount)'],
  [/Action 2 \(On second deep objection or senior retirement budget\)/g, 'Action 2 (Only when the author asks for a further discount)'],
  [/- Action 3 \(If unable to pay upfront\):[^\n]*/g, `- Action 3 (If they cannot pay in full): ${SEE}.`],
  [/On first pushback, offer the 20% courtesy[^\n]*/g, `Use them only when a discount is asked for (20% courtesy $799 / $1,439 / $559, then Senior Advisor $699 / $1,399 / $399). For budget hesitation, ${SEE}.`],
  [/MANDATORY ANTI-HANGUP RULE:[^\n]*/g, `LETTING THEM GO: if the author wants to end the call, let them; ${SEE}.`],
  [/If the author pushes back on the combined total, you may apply/g, 'If the author asks for a discount on the combined total, you may apply'],
  [/If and ONLY IF the author explicitly hesitates or raises a budget objection, step down one tier/g, 'ONLY IF the author asks for a discount, step down one tier'],
  [/Tier 1 \(First Budget Objection \/ Discount Request/g, 'Tier 1 (First Discount Request'],
  [/Tier 2 \(Second Deep Objection \/ Senior Budget Pushback/g, 'Tier 2 (Second Discount Request'],
  [/- Tier 3 \(Cannot Pay Full Amount Upfront[\s\S]*?(?=\n#|\n<!--)/g, `- Cannot pay in full: ${SEE}.\n`],
  [/ONLY IF the author explicitly hesitates or objects on budget:/g, 'ONLY IF the author asks for a discount:'],
  [/- \*\*Installments & Initial Deposit Protocol[\s\S]*?(?=\n# )/g, `- **Cannot pay in full**: ${SEE}.\n`],
  [/- Only if budget hesitation arises, offer to check courtesy eligibility[^\n]*/g, `- Budget hesitation: ${SEE}.`],
  [/- There is no discount on marketing plans\. Only when they ask or say the price is too high[^\n]*/g, `- There is no discount on marketing plans. For budget hesitation, ${SEE}.`],
  [/On a price or budget objection: acknowledge it calmly, restate the plan's price, and offer manageable[^\n]*/g, `On a price or budget objection: acknowledge it calmly, restate the plan's price, and ${SEE}.`],
  [/- \*\*Never volunteer\*\* a discount, coupon, courtesy rate, installment or down payment\.[^\n]*/g, `- **Never volunteer** a discount, coupon or courtesy rate. For budget hesitation or "let me think about it", ${SEE}.`],
  [/- If the author says the price is above their budget:[^\n]*/g, `- If the author says the price is above their budget: acknowledge it calmly, offer the Customized Marketing - 2 Months ($699) as our entry option if they were looking higher, then ${SEE}.`],
  [/or offer the installment option described there/g, `or ${SEE}`],
  [/NEVER invent discounts, percentages, deposit amounts, or payment plans/g, 'Apart from the two offers in CLOSING, NEVER invent discounts, percentages, deposit amounts or payment plans'],
  [/"Shall we go ahead\? I can get your payment set up right now, or do you have any questions first\?"/g, '"Let\'s get you started and onboarded. Shall I set up your payment now, or do you have any questions first?"'],
  [/asks for a discount or objects to the price/g, 'asks for a discount'],
  [/Only an explicit refusal means they are not ready: ask ONE gentle question about what is holding them back,/g, `Only a refusal means they are not ready: ${SEE},`],
];

/** Nothing matching this may be left after patching. */
export const LEFTOVER = /ANTI-HANGUP|What initial (?:deposit )?amount feels comfortable|objects to the price|First Budget Objection|easy monthly installments|\$100 is the minimum|offer manageable monthly installments/i;

export const PLAN_NODES = ['node_01kz8nwhkyeqkb3qvqj5q1r6vr', 'node_gw_plan_presentation', 'node_ab_plan_presentation', 'node_mkt_plan_presentation'];
export const BILLING_NODE = 'node_01kz8pf0sye9k9pmqaa8wm4vsk';
