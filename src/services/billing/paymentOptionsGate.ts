/**
 * Makes the voice agent check the payment options before it creates a link. Memory only, held on globalThis so
 * both tool routes share it. It rejects a given request at most once, so a server restart or a second instance
 * can never block a real payment.
 */
const TTL_MS = 60 * 60 * 1000;

const store = globalThis as typeof globalThis & { paymentOptionsSeen?: Map<string, number> };
const seen = (store.paymentOptionsSeen ??= new Map<string, number>());

const isFresh = (key: string) => Date.now() - (seen.get(key) ?? 0) < TTL_MS;

export function recordOptionsChecked(amount: number): void {
  seen.set(`checked|${amount}`, Date.now());
}

/** True when this link request must be sent back to check the options first. */
export function mustCheckOptionsFirst(email: unknown, rawAmount: unknown): boolean {
  const amount = Number(rawAmount);
  if (isFresh(`checked|${amount}`)) return false;
  const rejectionKey = `rejected|${String(email || '').trim().toLowerCase()}|${amount}`;
  if (isFresh(rejectionKey)) return false;
  seen.set(rejectionKey, Date.now());
  return true;
}

export const CHECK_OPTIONS_FIRST = {
  ok: false,
  error: 'Payment options have not been checked for this amount.',
  instructions:
    'Do NOT go to the billing team. Call get_payment_options with this amount, offer first_offer, wait for the author to choose, then call create_invoice_link again.',
};
