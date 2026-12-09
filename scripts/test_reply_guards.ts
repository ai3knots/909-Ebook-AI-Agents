/** Hard checks on live-chat replies: plan platforms and the goodbye ask. Usage: npx tsx scripts/test_reply_guards.ts */
import { ensureLeavingAsk } from '../src/chat_to_call/new_livechat/graph/replyGuards/leavingAsk';
import { extractExplicitAuthorName } from '../src/chat_to_call/new_livechat/graph/nameExtractor';
import { buildPriceSummary, replaceWithSummary, type DeliveryInput } from '../src/chat_to_call/new_livechat/graph/replyGuards/priceDelivery';
import { asksForACall } from '../src/chat_to_call/new_livechat/graph/contactTiming/callRequest';
import { withholdExactPrices } from '../src/chat_to_call/new_livechat/graph/replyGuards/priceWithoutLead';
import { correctPlanPlatforms } from '../src/chat_to_call/new_livechat/graph/replyGuards/planPlatforms';

const FIVE = 'Amazon Kindle, IngramSpark, Barnes & Noble, Kobo, and Walmart';
const SEEN = 'The Nationwide Publishing Plan includes proofreading, a custom cover, and full distribution across Amazon, Barnes & Noble, Apple Books, Google Play, and IngramSpark while you keep 100% of your royalties.';
const fixed = correctPlanPlatforms(SEEN, null);
const same = (text: string, current: 'nationwide' | 'global' | 'kickstarter' | null = null) => correctPlanPlatforms(text, current) === text;
const goodbye = 'Take all the time you need to look things over on our site, Liz. Have a wonderful rest of your day!';

const checks: Array<[string, boolean]> = [
  ['the reply seen live is corrected', fixed.includes(`across ${FIVE} while you keep`) && !/apple|google/i.test(fixed)],
  ['plan known from earlier in the chat', !/apple/i.test(correctPlanPlatforms('This plan publishes on Amazon, Apple Books and Kobo.', 'nationwide'))],
  ['Kickstarter is Amazon only', correctPlanPlatforms('The Kickstarter Plan covers Amazon, IngramSpark, and Walmart.', null) === 'The Kickstarter Plan covers Amazon.'],
  ['a correct Nationwide list is untouched', same(`The Nationwide Publishing Plan publishes on ${FIVE}.`)],
  ['the Global plan keeps Apple Books', same('The Global Publishing Plan covers Amazon, Apple Books, and Google Books.', 'nationwide')],
  ['comparing two plans: each keeps its own list', !/apple/i.test(correctPlanPlatforms('The Nationwide Plan covers Amazon and Apple Books. The Global Plan covers Amazon and Apple Books.', null).split('The Global')[0]) && /Global Plan covers Amazon and Apple Books/.test(correctPlanPlatforms('The Nationwide Plan covers Amazon and Apple Books. The Global Plan covers Amazon and Apple Books.', null))],
  ['saying what is not included is untouched', same('Apple Books is not part of the Nationwide Plan.')],
  ['the discovery question is untouched', same('Would you like Amazon only, or platforms like Barnes & Noble and Apple Books?')],
  ['a bare goodbye gets the call/number question', /your best number/i.test(ensureLeavingAsk(goodbye, 1)) && /call/i.test(ensureLeavingAsk(goodbye, 1)) && !/pric/i.test(ensureLeavingAsk(goodbye, 1)) && !/wonderful rest/i.test(ensureLeavingAsk(goodbye, 1))],
  ['the second goodbye asks in different words', ensureLeavingAsk(goodbye, 2) !== ensureLeavingAsk(goodbye, 1) && /email/i.test(ensureLeavingAsk(goodbye, 2))],
  ['an advisor phone number does not count as asking', /your best number/i.test(ensureLeavingAsk('You can give me a direct call at (470) 487-8977.', 1))],
  ['a reply that already asks is untouched', ensureLeavingAsk('Could you drop your best email before you go?', 2) === 'Could you drop your best email before you go?'],
];

const LEAKED = 'For our customized marketing plans, the 2-month campaign is $699 and the 3-month campaign is $1,199.\n\nShare your best email and phone number and I can give you the breakdown.';
checks.push(
  ['exact prices are withheld without a lead', !/699|1,199/.test(withholdExactPrices(LEAKED))],
  ['the price-for-contact swap is removed', !/email|breakdown/i.test(withholdExactPrices(LEAKED)) && !/fair swap|exact pricing/i.test(withholdExactPrices('I understand, Denial. As a fair swap, if you share your email address and best phone number with me right here in chat, I will give you the exact pricing details immediately. What are your best contact details?'))],
  ['a reply left without a way forward gets a call invite', /quick call/i.test(withholdExactPrices('The plan is $999 one-time.'))],
  ['the general range stays', withholdExactPrices('Packages range from $399 to $2,999 per book.') === 'Packages range from $399 to $2,999 per book.'],
  ['"lets talk over phone" is a call request', asksForACall('lets talk over phone') && asksForACall('yes call me right now')],
  ['"call me right now" does not rename the author', extractExplicitAuthorName(['yes call me right now']) === null && extractExplicitAuthorName(['call me Denials']) === 'Denials'],
  ['a refusal is not a call request', !asksForACall('please do not call me') && !asksForACall('I cant talk on the phone') && !asksForACall('not right now')],
);

const both: DeliveryInput = { marketing: true, marketingTier: 'two_month', needsPublishing: true, recommendedPlan: null, ghostwritingPrice: null, visitorText: 'I want multiple platforms' };
const summary = buildPriceSummary(both) ?? '';
const unknownReach = buildPriceSummary({ ...both, visitorText: 'autobiography' }) ?? '';
const LONG = 'Thanks for sharing your number, Denials. Our 2-Month plan is $699 with social media pages and blog posts. Publishing plans are Kickstarter $699, Nationwide $999 and Global $1,799. I have just dispatched our call to your phone.';
const short = replaceWithSummary(LONG, summary);
checks.push(
  ['one marketing plan, one publishing plan and the right total', summary.includes('$699') && summary.includes('Nationwide Publishing Plan is $999') && summary.includes('$1,698 for both') && !summary.includes('1,799')],
  ['the long price dump is replaced, human lines stay', !short.includes('1,799') && !short.includes('social media') && short.includes('Thanks for sharing') && short.includes('dispatched our call')],
  ['unknown platform asks instead of listing every price', !unknownReach.includes('999') && !unknownReach.includes('1,799') && unknownReach.includes('Amazon only, or on multiple platforms')],
  ['publishing only: a single price', buildPriceSummary({ ...both, marketing: false, recommendedPlan: 'Global Publishing Plan' }) === 'The Global Publishing Plan is $1,799, a one-time fee per book.'],
);

let failed = 0;
for (const [label, ok] of checks) {
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}`);
}
console.log(`\n${checks.length - failed}/${checks.length} passed`);
process.exit(failed ? 1 : 0);
