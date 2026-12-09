/**
 * Creates one small REAL invoice per payment method on Processing Secure and emails each pay link, without
 * touching any lead. The API cannot cancel invoices, so run it only on purpose.
 * Usage: npx tsx scripts/send_test_invoices.ts --to=<email> [--amount=5] [--only=card,wire] [--out=<file.json>]
 */
import fs from 'fs';
import { loadEnv } from './lib/elevenlabs_api';
import { PAYMENT_CHOICE_LABEL, PAYMENT_METHODS, type PaymentChoice } from '../src/lib/paymentMethodsConfig';

const arg = (name: string) => process.argv.find((a) => a.startsWith(`--${name}=`))?.split('=')[1];

async function sendOne(method: PaymentChoice, to: string, amount: number) {
  const { createPaymentInvoice } = await import('../src/services/billing/processingSecure.service');
  const { sendPayLinkEmail } = await import('../src/services/billing/payLinkEmail.service');
  const { resolveEmailIdentity } = await import('../src/services/mail/emailIdentity.service');
  const plan = `TEST ${PAYMENT_CHOICE_LABEL[method]} - please do not pay`;
  const invoice = await createPaymentInvoice({ name: 'Test Client', email: to, plan, amount, payment_choice: method });
  if (!invoice.ok || !invoice.pay_url) return { method, ok: false, error: invoice.error };

  const identity = { ...(await resolveEmailIdentity()), cc: '' };
  const emailed = await sendPayLinkEmail(
    { to, name: 'Test Client', plan, amount: invoice.amount ?? amount, payUrl: invoice.pay_url, invoiceNumber: invoice.invoice_number, paymentChoice: method },
    identity
  );
  return { method, ok: true, emailed, invoice: invoice.invoice_number, token: invoice.share_token, url: invoice.pay_url };
}

async function main() {
  loadEnv();
  const to = arg('to');
  if (!to) throw new Error('--to=<email> is required.');
  const amount = Number(arg('amount') || 5);
  const only = arg('only')?.split(',');
  const methods = PAYMENT_METHODS.filter((m) => !only || only.includes(m));
  const results = [];
  // One at a time so invoice numbers and emails arrive in a readable order.
  for (const method of methods) {
    const result = await sendOne(method, to, amount);
    console.log(JSON.stringify({ ...result, token: undefined, url: undefined }));
    results.push(result);
  }
  const out = arg('out');
  if (out) fs.writeFileSync(out, JSON.stringify(results, null, 2), 'utf8');
  process.exit(results.every((r) => r.ok) ? 0 : 1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
