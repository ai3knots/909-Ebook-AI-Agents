import { getInvoiceStatus, type InvoiceStatus } from './processingSecure.service';
import { readSimulatedPayment } from './paymentSimulation.service';

export interface EffectiveInvoiceStatus extends InvoiceStatus {
  simulated?: boolean;
}

/**
 * The status the rest of the system should trust: Processing Secure first (a real payment always wins),
 * then the simulated payment for eligible test invoices. countCheck is true only for the agent's own status
 * check, so background lookups never advance the simulated customer.
 */
export async function getEffectiveInvoiceStatus(
  shareToken: string,
  opts: { countCheck?: boolean } = {}
): Promise<EffectiveInvoiceStatus> {
  const real = await getInvoiceStatus(shareToken);
  if (real.ok && real.paid) return real;
  const sim = await readSimulatedPayment(shareToken, Boolean(opts.countCheck));
  if (sim?.paid) return { ok: true, paid: true, status: 'paid', clientEmail: sim.email, simulated: true };
  return real;
}
