import { buildBillingNote, EMPTY_BILLING_VARS, type BillingStatus } from '../../src/services/billing/billingState.service';
import { createPaymentInvoice } from '../../src/services/billing/processingSecure.service';
import type { E2EScenarioSpec, E2ESimulationResult } from './scenarios';

/**
 * Shared fixtures for the billing memory scenarios (callbacks E2E-10..12, open invoice on a normal call E2E-13..17).
 * Billing variables are built exactly as the call workers build them, so the workflow start edges and the
 * gated Intro edges are exercised for real.
 */
export const EMAIL = process.env.E2E_PAID_EMAIL || 'ai.3knots@gmail.com';
export const PLAN = 'Nationwide Ghostwriting Plan';
/** Fixture invoices stay at the simulator cap so a real customer can never be affected. */
export const FIXTURE_AMOUNT = 5;

export const CHAT = [
  'Published Author',
  'Roger Hayes',
  'I want to publish a memoir about my grandmother',
  'I have only her memories and notes, I need a ghostwriter, around 80 pages',
  `Yes I am free for a call. My email is ${EMAIL} and my phone is 229-555-0148`,
];

export const BASE_SPEC = {
  authorName: 'Roger Hayes',
  authorEmail: EMAIL,
  authorPhone: '(229) 555-0148',
  bookTopicFallback: 'memoir about his grandmother',
  chatTurns: CHAT,
  maxTurns: 16,
  realBillingTools: true,
  checkContext: () => [],
} satisfies Partial<E2EScenarioSpec>;

export function agentTextBy(sim: E2ESimulationResult, pick: (nodeId?: string) => boolean): string {
  return sim.transcript
    .filter((t) => t.role === 'agent' && t.message && pick(t.nodeId))
    .map((t) => t.message)
    .join('\n');
}
export const allAgentText = (sim: E2ESimulationResult) => agentTextBy(sim, () => true);

/** Billing dynamic variables as getBillingDynamicVars builds them (share_token seeded from the saved token). */
export function billingVars(state: BillingStatus | 'none', entry: string, token: string, greeting: string, amount = String(FIXTURE_AMOUNT)) {
  const stateVars =
    state === 'none'
      ? { ...EMPTY_BILLING_VARS }
      : {
          billing_state: state,
          billing_share_token: token,
          billing_invoice_number: 'PS-TEST',
          billing_amount: amount,
          billing_plan: PLAN,
          billing_note: buildBillingNote(state, amount, PLAN),
          share_token: token,
        };
  return {
    ...stateVars,
    billing_entry: entry,
    opening_greeting: greeting,
    service_track: 'ghostwriting',
    quoted_plan_name: PLAN,
  } as Record<string, string>;
}

/** A normal inbound call from a known author who is past the plan stage (not a billing callback). */
export function inboundVars(state: BillingStatus | 'none', token: string) {
  return {
    ...billingVars(state, 'none', token, 'Hi Roger, welcome back to Marketing and Publishing House, this is Alex. How can I help you today?'),
    call_direction: 'inbound',
    last_completed_stage: 'plan_presentation',
    last_outcome: 'plan_presented',
  } as Record<string, string>;
}

/** Creates a real, UNPAID test invoice (simulator-sized) and returns its share token. */
export async function createPendingFixture(label: string): Promise<string> {
  const inv = await createPaymentInvoice({ name: 'Roger Hayes', email: EMAIL, plan: `E2E ${label}`, amount: FIXTURE_AMOUNT });
  if (!inv.ok || !inv.share_token) throw new Error(`${label}: could not create fixture invoice: ${inv.error}`);
  return inv.share_token;
}

/** Marks a fixture invoice as paid in the payment simulator (the live status check reads it). */
export async function markFixturePaid(token: string): Promise<void> {
  const connectDB = (await import('../../src/lib/mongodb')).default;
  const SimulatedPayment = (await import('../../src/models/SimulatedPayment')).default;
  await connectDB();
  await SimulatedPayment.updateOne(
    { shareToken: token },
    { $set: { email: EMAIL.toLowerCase(), amount: FIXTURE_AMOUNT, paidAt: new Date() }, $setOnInsert: { checks: 0 } },
    { upsert: true }
  );
}

export const calledWithToken = (sim: E2ESimulationResult, tool: string, token: string) =>
  sim.toolCallArgs.some((t) => t.name === tool && t.raw.includes(token));

/** Agent turns that bring up the open payment (used to check it is mentioned, and only once). */
export const OPEN_PAYMENT_RE = /(payment|invoice)[^.?!]{0,80}(still open|still pending|not (been )?(paid|completed|finished)|outstanding|open)|finish (that|the payment|paying)/i;
export const mentionsOpenPayment = (sim: E2ESimulationResult) =>
  sim.transcript.filter((t) => t.role === 'agent' && OPEN_PAYMENT_RE.test(t.message)).length;

/** Any dollar amount other than the fixture amount means a re-pitch or a new price. */
export function otherPrices(text: string): string[] {
  return [...text.matchAll(/\$\s?(\d[\d,]*)/g)].map((m) => m[1]).filter((v) => v !== String(FIXTURE_AMOUNT));
}
