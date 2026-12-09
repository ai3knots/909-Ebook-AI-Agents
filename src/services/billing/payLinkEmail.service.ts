import { PAYMENT_CHOICE_LABEL, paymentPageHint, paymentProofNote, type PaymentChoice } from '@/lib/paymentMethodsConfig';
import { balanceDue, formatUsd as formatAmount } from '@/lib/partPayment';
import * as t from '@/lib/mail/template';
import type { EmailIdentity } from '@/lib/mail/template';
import { sendBrandedEmail } from '@/services/mail/sendBrandedEmail';

export interface PayLinkEmailInput {
  to: string;
  name: string;
  plan: string;
  amount: number;
  /** Full plan price when `amount` is only part of it. */
  totalAmount?: number;
  payUrl: string;
  invoiceNumber?: string;
  paymentChoice?: PaymentChoice;
}

const BUTTON_LABEL = 'Pay securely';
const CARD_SAFETY_NOTE =
  'Your card details go straight to our secure payment provider and never touch our website. We will never ask for card details by phone or email.';
const OTHER_SAFETY_NOTE =
  'Only use the payment details shown on that secure page. We will never ask for card or bank details by phone or email.';

const safetyNote = (choice?: PaymentChoice) => (!choice || choice === 'card' ? CARD_SAFETY_NOTE : OTHER_SAFETY_NOTE);

/** Extra sentence for a part payment, empty for a full one. */
function balanceSentence(i: PayLinkEmailInput): string {
  if (!i.totalAmount) return '';
  return `This is a part payment of the ${formatAmount(i.totalAmount)} plan total; the balance of ${formatAmount(balanceDue(i.totalAmount, i.amount))} is paid later. `;
}

function firstName(name: string): string {
  return (name || 'there').trim().split(' ')[0] || 'there';
}

export function buildPayLinkSubject(plan: string): string {
  return `Your secure payment link - ${plan}`;
}

/** How to pay, worded for the method the author chose (card is the default on the page). */
function methodSentence(choice?: PaymentChoice): string {
  if (!choice || choice === 'card') return 'You can pay with your credit or debit card right on the page.';
  if (choice === 'paypal') return 'You chose to pay with PayPal: the page takes you to PayPal to approve the payment.';
  return `You chose to pay by ${PAYMENT_CHOICE_LABEL[choice]}: the page shows how to complete it.`;
}

/** The one place that defines what the pay-link email says, so the agent can describe it word for word. */
export function buildPayLinkEmailSummary(i: PayLinkEmailInput, identity: EmailIdentity) {
  const method = i.paymentChoice ? PAYMENT_CHOICE_LABEL[i.paymentChoice] : null;
  const pageHint = i.paymentChoice ? paymentPageHint(i.paymentChoice) : null;
  const subject = buildPayLinkSubject(i.plan);
  const proof = paymentProofNote(i.paymentChoice);
  return {
    from: identity.senderName,
    after_paying: proof,
    subject,
    amount: formatAmount(i.amount),
    plan: i.plan,
    button_label: BUTTON_LABEL,
    method,
    page_hint: pageHint,
    description:
      `An email from ${identity.senderName} with the subject "${subject}". It says hello to ${firstName(i.name)}, ` +
      `shows the plan, ${i.invoiceNumber ? `invoice ${i.invoiceNumber}, ` : ''}and the amount due of ${formatAmount(i.amount)}` +
      `${method ? ` to be paid by ${method}` : ''}, and has one orange button labelled "${BUTTON_LABEL}". ` +
      balanceSentence(i) +
      `The button opens our secure payment page${pageHint ? `, which shows ${pageHint}` : ''}. ` +
      `${proof ? `The email also says: ${proof} ` : ''}You never need to share card or bank details by phone or email.`,
  };
}

function detailRows(i: PayLinkEmailInput): Array<[string, string]> {
  const rows: Array<[string, string]> = [['Plan', i.plan]];
  if (i.invoiceNumber) rows.push(['Invoice', i.invoiceNumber]);
  if (i.totalAmount) rows.push(['Plan total', formatAmount(i.totalAmount)]);
  rows.push(['Amount due now', formatAmount(i.amount)]);
  if (i.totalAmount) rows.push(['Balance, paid later', formatAmount(balanceDue(i.totalAmount, i.amount))]);
  return rows;
}

function proofSection(choice?: PaymentChoice): string[] {
  const note = paymentProofNote(choice);
  return note ? [t.sectionBox('After you pay', t.paragraph(note))] : [];
}

export function renderPayLinkHtml(i: PayLinkEmailInput, identity: EmailIdentity): string {
  return t.renderEmailShell({
    identity,
    title: buildPayLinkSubject(i.plan),
    previewLine: `Your secure payment link for the ${i.plan} (${formatAmount(i.amount)}).`,
    footerRef: i.invoiceNumber ? `Invoice ${i.invoiceNumber}` : undefined,
    body: [
      t.greeting(i.name),
      t.paragraph(`Thank you for choosing us for your book. Here is your secure payment link. ${methodSentence(i.paymentChoice)}`),
      t.detailsBox(detailRows(i), true),
      t.button(i.payUrl, BUTTON_LABEL),
      ...proofSection(i.paymentChoice),
      t.note(safetyNote(i.paymentChoice)),
      t.paragraph('Any questions? Just reply to this email or give us a call.'),
      t.callButton(identity),
      t.signature(identity),
    ].join('\n'),
  });
}

function renderPayLinkText(i: PayLinkEmailInput, identity: EmailIdentity): string {
  return [
    `Hi ${firstName(i.name)},`,
    `Thank you for choosing us for your book. Here is your secure payment link. ${methodSentence(i.paymentChoice)}`,
    ...detailRows(i).map(([k, v]) => `${k}: ${v}`),
    `Pay securely: ${i.payUrl}`,
    ...[paymentProofNote(i.paymentChoice)].filter((line): line is string => Boolean(line)),
    safetyNote(i.paymentChoice),
    `Any questions? Just reply to this email${identity.phoneDisplay ? ` or call us at ${identity.phoneDisplay}` : ''}.`,
    `Warm regards,\n${identity.advisorName}\n${t.EMAIL_COMPANY.legalName}`,
  ].join('\n\n');
}

/** Emails the secure pay link. Returns false (never throws) so the call flow can fall back safely. */
export async function sendPayLinkEmail(input: PayLinkEmailInput, identity: EmailIdentity): Promise<boolean> {
  const res = await sendBrandedEmail({
    identity,
    to: input.to,
    subject: buildPayLinkSubject(input.plan),
    html: renderPayLinkHtml(input, identity),
    text: renderPayLinkText(input, identity),
  });
  if (!res.ok) console.warn('[payLinkEmail] send failed:', res.error);
  return res.ok;
}
