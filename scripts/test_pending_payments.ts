/**
 * Pending-payment sweep against the database with a throwaway lead and a simulated paid invoice. No email is
 * sent: the first run only marks the payment, and forms wait for the in-call grace period.
 * Usage: npx tsx scripts/test_pending_payments.ts
 */
import { loadEnv } from './lib/elevenlabs_api';

async function main() {
  loadEnv();
  const { default: connectDB } = await import('../src/lib/mongodb');
  const { default: Lead } = await import('../src/models/Lead');
  const { default: SimulatedPayment } = await import('../src/models/SimulatedPayment');
  const { sweepPendingPayments } = await import('../src/services/billing/pendingPayments.service');
  await connectDB();

  const stamp = Date.now();
  const email = `sweep.test.${stamp}@example.com`;
  const earlier = `sweeptest${stamp}paid`;
  const latest = `sweeptest${stamp}open`;
  const lead = await Lead.create({ firstName: 'Sweep', lastName: 'Test', email, phoneNumber: '+15550000000' });
  const checks: Array<[string, boolean]> = [];
  try {
    await Lead.updateOne({ _id: lead._id }, { $set: { billing: { shareToken: latest, earlierTokens: [earlier], autoForms: true, status: 'pending', email, updatedAt: new Date() } } } as any);
    await SimulatedPayment.create({ shareToken: earlier, email, amount: 5, checks: 0, paidAt: new Date() });

    const first = await sweepPendingPayments();
    const marked: any = await Lead.findById(lead._id).lean();
    checks.push(['payment on an earlier link is detected', marked.billing.status === 'paid' && marked.billing.shareToken === earlier]);
    checks.push(['no forms in the same run', first.formsSent === 0]);
    const second = await sweepPendingPayments();
    checks.push(['forms wait for the in-call grace period', second.formsSent === 0 && second.errors.length === 0]);
  } finally {
    await Lead.deleteOne({ _id: lead._id });
    await SimulatedPayment.deleteOne({ shareToken: earlier });
  }
  for (const [label, ok] of checks) console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}`);
  process.exit(checks.every(([, ok]) => ok) ? 0 : 1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
