import connectDB from '@/lib/mongodb';
import SimulatedPayment from '@/models/SimulatedPayment';
import { getSimulationPaidAfterChecks, isSimulationEligible } from '@/lib/paymentSimulationConfig';

export interface SimulatedStatus {
  paid: boolean;
  email: string;
  checks: number;
}

/** Registers a freshly created invoice for simulation when (and only when) it is an eligible test invoice. */
export async function registerSimulatedInvoice(rec: { shareToken?: string; email?: string; amount?: number }): Promise<boolean> {
  if (!rec.shareToken || !isSimulationEligible(rec.email, rec.amount)) return false;
  try {
    await connectDB();
    await SimulatedPayment.updateOne(
      { shareToken: rec.shareToken },
      { $setOnInsert: { shareToken: rec.shareToken, email: rec.email!.trim().toLowerCase(), amount: rec.amount, checks: 0 } },
      { upsert: true }
    );
    return true;
  } catch (err) {
    console.warn('[paymentSimulation] register failed:', err);
    return false;
  }
}

/**
 * Reads the simulated state of an invoice. With countCheck (an explicit agent status check) it advances the
 * simulated customer: unpaid for the first checks, then paid. Returns null for any non-simulated invoice.
 */
export async function readSimulatedPayment(shareToken: string, countCheck: boolean): Promise<SimulatedStatus | null> {
  try {
    await connectDB();
    const doc = countCheck
      ? await SimulatedPayment.findOneAndUpdate({ shareToken }, { $inc: { checks: 1 } }, { new: true })
      : await SimulatedPayment.findOne({ shareToken });
    if (!doc) return null;
    if (!doc.paidAt && doc.checks >= getSimulationPaidAfterChecks()) {
      doc.paidAt = new Date();
      await doc.save();
    }
    return { paid: Boolean(doc.paidAt), email: doc.email, checks: doc.checks };
  } catch (err) {
    console.warn('[paymentSimulation] read failed:', err);
    return null;
  }
}
