/** Offline checks for the payment offer order. Usage: npx tsx scripts/test_payment_options.ts */
import { normalizePaymentChoice } from '../src/lib/paymentMethodsConfig';
import { buildPaymentOffers } from '../src/services/billing/paymentOptions.service';

const ALL = ['card', 'check', 'wire', 'ach', 'zelle', 'venmo', 'paypal'];
const keys = (list?: Array<{ key: string }>) => (list || []).map((o) => o.key).join(',');
const within = buildPaymentOffers(ALL);
const above = buildPaymentOffers(ALL.filter((m) => m !== 'card'));

const checks: Array<[string, boolean]> = [
  ['card is offered first, alone', keys(within.first_offer) === 'card'],
  ['wire/ACH second, wallets third', keys(within.second_offer) === 'wire,ach' && keys(within.third_offer) === 'zelle,venmo,paypal'],
  ['check only if asked', keys(within.only_if_asked) === 'check' && !/check/.test(keys(within.first_offer) + keys(within.second_offer) + keys(within.third_offer))],
  ['amount over the card limit starts at wire/ACH', keys(above.first_offer) === 'wire,ach' && keys(above.second_offer) === 'zelle,venmo,paypal' && keys(above.third_offer) === ''],
  ['nothing usable is a failure', buildPaymentOffers([]).ok === false],
  ['words map to methods', ['Credit card', 'debit', 'wire transfer', 'ACH', 'a cheque', 'Zelle', 'venmo', 'Pay Pal'].map(normalizePaymentChoice).join() === 'card,card,wire,ach,check,zelle,venmo,paypal'],
  ['unclear words are not guessed', normalizePaymentChoice('bank transfer') === null && normalizePaymentChoice('') === null],
];

let failed = 0;
for (const [label, ok] of checks) {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}`);
  if (!ok) failed += 1;
}
console.log(`${checks.length - failed}/${checks.length} passed`);
process.exit(failed ? 1 : 0);
