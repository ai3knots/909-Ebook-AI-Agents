/**
 * Payment simulation for end-to-end tests (agent call -> pay link -> paid -> onboarding forms).
 * OFF unless PAYMENT_SIM_EMAILS lists the test mailboxes. A simulated invoice must also be small, so a real
 * customer can never be marked paid: only allowlisted test emails with amounts up to the cap are eligible.
 */
export const SIM_MAX_AMOUNT_USD = 5;
const DEFAULT_PAID_AFTER_CHECKS = 2;

export function getSimulationEmails(): string[] {
  return String(process.env.PAYMENT_SIM_EMAILS || '')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
}

/** The simulated customer "pays" on this many agent status checks (the first checks stay unpaid, like real life). */
export function getSimulationPaidAfterChecks(): number {
  const n = Number(process.env.PAYMENT_SIM_PAID_AFTER_CHECKS);
  return Number.isFinite(n) && n >= 1 ? Math.floor(n) : DEFAULT_PAID_AFTER_CHECKS;
}

export function isSimulationEligible(email?: string | null, amount?: number | null): boolean {
  const e = String(email || '').trim().toLowerCase();
  const a = Number(amount);
  if (!e || !Number.isFinite(a) || a <= 0 || a > SIM_MAX_AMOUNT_USD) return false;
  return getSimulationEmails().includes(e);
}
