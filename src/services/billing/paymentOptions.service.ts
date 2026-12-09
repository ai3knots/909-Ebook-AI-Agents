import { ON_REQUEST_METHODS, PAYMENT_CHOICE_LABEL, PAYMENT_TIERS, type PaymentChoice } from '@/lib/paymentMethodsConfig';
import { getUsableGateways } from './processingSecure.service';
import { recordOptionsChecked } from './paymentOptionsGate';

export interface PaymentOption {
  key: PaymentChoice;
  label: string;
}

export interface PaymentOptionsResult {
  ok: boolean;
  error?: string;
  /** What to offer first, then the fallbacks, in order. Methods that cannot take this amount are left out. */
  first_offer?: PaymentOption[];
  second_offer?: PaymentOption[];
  third_offer?: PaymentOption[];
  only_if_asked?: PaymentOption[];
  instructions?: string;
}

const toOptions = (keys: readonly PaymentChoice[], usable: string[]): PaymentOption[] =>
  keys.filter((k) => usable.includes(k)).map((k) => ({ key: k, label: PAYMENT_CHOICE_LABEL[k] }));

/** Orders the methods the payment API says can take this amount into the offers the agent makes one at a time. */
export function buildPaymentOffers(usable: string[]): PaymentOptionsResult {
  const [first = [], second = [], third = []] = PAYMENT_TIERS.map((tier) => toOptions(tier, usable)).filter((t) => t.length);
  const onlyIfAsked = toOptions(ON_REQUEST_METHODS, usable);
  if (!first.length) return { ok: false, error: 'No payment method is available for this amount.' };
  return {
    ok: true,
    first_offer: first,
    second_offer: second,
    third_offer: third,
    only_if_asked: onlyIfAsked,
    instructions:
      'Offer ONLY first_offer. Move to second_offer only after the author declines it, then third_offer, then the billing team. Never list everything at once and never mention that a method is missing.',
  };
}

/** Which methods to offer for this amount, checked live so a changed card limit applies without a deploy. */
export async function getPaymentOptions(rawAmount: unknown): Promise<PaymentOptionsResult> {
  const amount = Number(String(rawAmount ?? '').replace(/[$,\s]/g, ''));
  if (!Number.isFinite(amount) || amount <= 0) return { ok: false, error: 'amount must be the agreed total in digits.' };
  const usable = await getUsableGateways(amount);
  if (!usable) return { ok: false, error: 'Payment options could not be checked.' };
  const offers = buildPaymentOffers(usable);
  if (offers.ok) recordOptionsChecked(amount);
  return offers;
}
