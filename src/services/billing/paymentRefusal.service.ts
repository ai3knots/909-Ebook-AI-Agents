import { buildPaymentOffers, type PaymentOptionsResult } from './paymentOptions.service';
import { getUsableGateways, type InvoiceResult } from './processingSecure.service';

export type RefusedResult = InvoiceResult & Omit<PaymentOptionsResult, 'ok' | 'error'>;

const RETRY_INSTRUCTIONS =
  'This method cannot be used now. Do NOT go to the billing team. Say you can do it another way, offer the first of first_offer, second_offer, third_offer that the author has not declined, wait for their choice, then create the link with it. Use the billing team only if they decline all of these.';

/** Adds the methods that can still be offered to a refused-method result, so the call can carry on. */
export async function withRemainingOffers(result: InvoiceResult, rawAmount: unknown): Promise<RefusedResult> {
  const usable = await getUsableGateways(Number(rawAmount));
  if (!usable) return result;
  const offers = buildPaymentOffers(usable.filter((key) => key !== result.payment_choice));
  if (!offers.ok) return result;
  return { ...offers, ...result, instructions: RETRY_INSTRUCTIONS };
}
