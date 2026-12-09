import { createPaymentInvoice, type CreateInvoiceInput, type InvoiceResult } from './processingSecure.service';
import { buildPayLinkEmailSummary, sendPayLinkEmail } from './payLinkEmail.service';
import { recordInvoiceCreated } from './billingState.service';
import { registerSimulatedInvoice } from './paymentSimulation.service';
import { withRemainingOffers } from './paymentRefusal.service';
import { CHECK_OPTIONS_FIRST, mustCheckOptionsFirst } from './paymentOptionsGate';
import { partPaymentTotal } from '@/lib/partPayment';
import { resolveEmailIdentity } from '@/services/mail/emailIdentity.service';

export interface PaymentLinkInput extends CreateInvoiceInput {
  service_track?: string;
  /** Set by agents that have the get_payment_options tool. */
  require_options?: string | boolean;
}

export interface PaymentLinkResult extends InvoiceResult {
  email_sent?: boolean;
  /** Exactly what the author will see in the email, for the agent to read out. */
  email_summary?: ReturnType<typeof buildPayLinkEmailSummary>;
}

/**
 * One call for the voice agent: create the invoice for the chosen payment method, remember it on the lead,
 * email the secure link, and return a word-for-word summary of that email.
 * A duplicate (same author, plan, amount and method inside the dedupe window) never re-records or re-emails.
 */
export async function createAndSendPaymentLink(input: PaymentLinkInput): Promise<PaymentLinkResult> {
  if (String(input.require_options) === 'true' && mustCheckOptionsFirst(input.email, input.amount)) return CHECK_OPTIONS_FIRST;
  const result = await createPaymentInvoice(input);
  if (result.method_refused) return withRemainingOffers(result, input.amount);
  if (!result.ok || !result.pay_url) return result;

  const amount = result.amount ?? Number(input.amount);
  const totalAmount = partPaymentTotal(input.total_amount, amount);
  const emailInput = {
    to: String(input.email).trim(),
    name: String(input.name || '').trim(),
    plan: String(input.plan).trim(),
    amount,
    totalAmount,
    payUrl: result.pay_url,
    invoiceNumber: result.invoice_number,
    paymentChoice: result.payment_choice,
  };
  // One identity for the email AND what the agent says about it, so they always match.
  const identity = await resolveEmailIdentity();
  const email_summary = buildPayLinkEmailSummary(emailInput, identity);
  if (result.duplicate) return { ...result, email_sent: false, email_summary };

  await recordInvoiceCreated({
    phone: input.phone,
    email: input.email,
    shareToken: result.share_token,
    invoiceNumber: result.invoice_number,
    amount: result.amount,
    totalAmount,
    plan: input.plan,
    track: input.service_track,
    paymentMethod: result.payment_choice,
  });
  await registerSimulatedInvoice({ shareToken: result.share_token, email: input.email, amount: result.amount });
  const email_sent = await sendPayLinkEmail(emailInput, identity);
  return { ...result, email_sent, email_summary };
}
