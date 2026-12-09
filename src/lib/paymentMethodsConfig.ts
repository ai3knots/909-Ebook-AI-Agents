/**
 * How the author chooses to pay. Pure config, shared by server code and the voice-agent tool contract.
 * Keys are the public method keys of the Processing Secure API (GET /api/gateways). Card processors are
 * never named: "card" is routed by the payment API itself, by amount.
 */
export const PAYMENT_METHODS = ['card', 'wire', 'ach', 'check', 'zelle', 'venmo', 'paypal'] as const;

export type PaymentChoice = (typeof PAYMENT_METHODS)[number];

export const PAYMENT_CHOICE_LABEL: Record<PaymentChoice, string> = {
  card: 'credit or debit card',
  wire: 'wire transfer',
  ach: 'ACH bank transfer',
  check: 'check',
  zelle: 'Zelle',
  venmo: 'Venmo',
  paypal: 'PayPal',
};

/** Offered strictly in this order, one tier at a time; the next tier only after the author declines. */
export const PAYMENT_TIERS: readonly (readonly PaymentChoice[])[] = [['card'], ['wire', 'ach'], ['zelle', 'venmo', 'paypal']];

/** Never offered by the agent; used only when the author asks for it. */
export const ON_REQUEST_METHODS: readonly PaymentChoice[] = ['check'];

/** Real people on the billing team, for an author no method works for. */
export const BILLING_TEAM_PHONE = '+16787235922';

/** Where authors send proof of a payment the payment page cannot confirm by itself. */
export const PAYMENT_PROOF_EMAIL = 'billing@marketingandpublishinghousellc.com';

/** What the author must send after paying, or null when the payment confirms itself (card, PayPal). */
export function paymentProofNote(choice?: PaymentChoice | null): string | null {
  if (!choice || choice === 'card' || choice === 'paypal') return null;
  const proof =
    choice === 'check'
      ? 'clear pictures of your check, the sealed envelope and the mailing receipt with tracking number'
      : 'a screenshot or receipt of the payment showing the amount, date and reference number';
  return `After you pay, please email ${proof} to ${PAYMENT_PROOF_EMAIL}. Your invoice is marked paid once our billing team confirms it.`;
}

/** What the author sees on the secure payment page for each choice (read out by the agent, shown in the email). */
export function paymentPageHint(choice: PaymentChoice): string {
  if (choice === 'card') return 'a secure card form where you enter your card number, expiry date and security code yourself';
  if (choice === 'paypal') return 'a PayPal button that takes you to PayPal to approve the payment';
  return `how to pay this invoice by ${PAYMENT_CHOICE_LABEL[choice]}`;
}

const CHOICE_PATTERNS: Array<[RegExp, PaymentChoice]> = [
  [/pay ?pal/, 'paypal'],
  [/\bvenmo\b/, 'venmo'],
  [/\bzelle\b/, 'zelle'],
  [/\bach\b|\ba\.c\.h\b/, 'ach'],
  [/\bwire\b/, 'wire'],
  [/\b(check|cheque)\b/, 'check'],
  [/\b(card|credit|debit|visa|master ?card|amex)\b/, 'card'],
];

/** Accepts the words an author or the LLM might use and returns the canonical choice, or null if unclear. */
export function normalizePaymentChoice(raw?: string | null): PaymentChoice | null {
  const t = String(raw || '').trim().toLowerCase();
  if (!t) return null;
  return CHOICE_PATTERNS.find(([pattern]) => pattern.test(t))?.[1] ?? null;
}
