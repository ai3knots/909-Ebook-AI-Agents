/** A part payment (50% or $100 now, the rest later) must never read as paid in full. Pure, dependency-free. */
export const MIN_PART_PAYMENT_USD = 100;

/** The full plan price when `amountDue` is only part of it, otherwise undefined. */
export function partPaymentTotal(rawTotal: unknown, amountDue: number): number | undefined {
  const total = Number(String(rawTotal ?? '').replace(/[$,\s]/g, ''));
  return Number.isFinite(total) && total > amountDue ? total : undefined;
}

export function formatUsd(amount: number): string {
  return `$${amount.toLocaleString('en-US', { minimumFractionDigits: 2 })}`;
}

export function balanceDue(total: number, amountDue: number): number {
  return Math.round((total - amountDue) * 100) / 100;
}
