import connectDB from '@/lib/mongodb';
import Lead from '@/models/Lead';
import { getPhoneLast10, isValidEmail } from '@/lib/shared';
import { balanceDue } from '@/lib/partPayment';
import type { PaymentChoice } from '@/lib/paymentMethodsConfig';
import { getEffectiveInvoiceStatus } from './paymentStatus.service';

/**
 * Persistent billing memory on the Lead, so any later call (callback, inbound, follow-up)
 * knows whether the author is mid-payment, has paid, or already received the onboarding forms.
 */
export type BillingStatus = 'pending' | 'paid' | 'forms_sent';

export interface BillingDynamicVars {
  billing_state: 'none' | BillingStatus;
  billing_share_token: string;
  billing_invoice_number: string;
  billing_amount: string;
  billing_plan: string;
  billing_note: string;
  /** Where the workflow starts: 'none' = normal intro, 'billing' = resume the payment, 'forms' = send forms. */
  billing_entry: 'none' | 'billing' | 'forms';
  /**
   * Seeds the in-call share_token with the saved invoice token, so check_payment_status / send_onboarding_forms
   * work on a callback where create_payment_link never ran. A new link in the call overwrites it.
   */
  share_token: string;
}

export const EMPTY_BILLING_VARS: BillingDynamicVars = {
  billing_state: 'none',
  billing_share_token: '',
  billing_invoice_number: '',
  billing_amount: '',
  billing_plan: '',
  billing_note: 'No payment has been started with this author.',
  billing_entry: 'none',
  share_token: '',
};

interface LeadKeys {
  phone?: string;
  email?: string;
}

/** Finds the lead by phone (last 10 digits) first, then by email. */
export async function findLeadByContact({ phone, email }: LeadKeys) {
  await connectDB();
  const last10 = getPhoneLast10(phone);
  if (last10) {
    const regex = last10.split('').join('\\D*') + '$';
    const byPhone = await Lead.findOne({ phoneNumber: { $regex: regex } }).sort({ updatedAt: -1 });
    if (byPhone) return byPhone;
  }
  if (isValidEmail(email)) {
    return Lead.findOne({ email: new RegExp(`^${escapeRegex(email!.trim())}$`, 'i') }).sort({ updatedAt: -1 });
  }
  return null;
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export interface InvoiceRecord extends LeadKeys {
  shareToken?: string;
  invoiceNumber?: string;
  amount?: number;
  totalAmount?: number;
  plan?: string;
  track?: string;
  paymentMethod?: PaymentChoice;
}

const MAX_EARLIER_TOKENS = 5;

/** Links already sent and still unpaid stay payable (the API cannot cancel them), so they are remembered. */
function earlierTokens(billing: any, newToken: string): string[] {
  if (billing?.status !== 'pending') return [];
  const tokens = [...(billing.earlierTokens || []), billing.shareToken].filter((t: string) => t && t !== newToken);
  return Array.from(new Set<string>(tokens)).slice(-MAX_EARLIER_TOKENS);
}

/** Called right after an invoice is created. Never throws: billing memory must not break a payment. */
export async function recordInvoiceCreated(rec: InvoiceRecord): Promise<void> {
  try {
    const lead = await findLeadByContact(rec);
    if (!lead || !rec.shareToken) return;
    await Lead.updateOne(
      { _id: lead._id },
      {
        $set: {
          billing: {
            shareToken: rec.shareToken,
            invoiceNumber: rec.invoiceNumber,
            amount: rec.amount,
            totalAmount: rec.totalAmount,
            plan: rec.plan,
            track: rec.track || lead.billing?.track,
            email: rec.email,
            paymentMethod: rec.paymentMethod,
            earlierTokens: earlierTokens(lead.billing, rec.shareToken),
            autoForms: true,
            status: 'pending',
            resumeRequested: false,
            updatedAt: new Date(),
          },
        },
      }
    );
  } catch (err) {
    console.warn('[billingState] recordInvoiceCreated failed:', err);
  }
}

/** Called after the onboarding forms were emailed: forms sent means payment is complete. */
export async function markFormsSent(email?: string): Promise<void> {
  try {
    if (!isValidEmail(email)) return;
    await connectDB();
    const lead = await Lead.findOne({ 'billing.email': new RegExp(`^${escapeRegex(email!.trim())}$`, 'i') }).sort({
      'billing.updatedAt': -1,
    });
    if (!lead?.billing?.shareToken) return;
    await Lead.updateOne(
      { _id: lead._id },
      { $set: { 'billing.status': 'forms_sent', 'billing.resumeRequested': false, 'billing.formsSentAt': new Date(), 'billing.updatedAt': new Date() } }
    );
  } catch (err) {
    console.warn('[billingState] markFormsSent failed:', err);
  }
}

/** Called when a live status check sees the invoice paid. Never throws, never downgrades forms_sent. */
export async function markInvoicePaid(shareToken: string): Promise<void> {
  try {
    if (!shareToken) return;
    await connectDB();
    const now = new Date();
    await Lead.updateOne(
      { 'billing.shareToken': shareToken, 'billing.status': 'pending' },
      { $set: { 'billing.status': 'paid', 'billing.paidAt': now, 'billing.updatedAt': now } }
    );
  } catch (err) {
    console.warn('[billingState] markInvoicePaid failed:', err);
  }
}

/** Flags a pending invoice so the next scheduled callback resumes billing. Returns true if flagged. */
export async function requestBillingResume(leadId: any): Promise<boolean> {
  const res = await Lead.updateOne(
    { _id: leadId, 'billing.status': 'pending' },
    { $set: { 'billing.resumeRequested': true, 'billing.updatedAt': new Date() } }
  );
  return res.modifiedCount > 0;
}

/** Pending invoices are re-checked live; a paid result is persisted. Never downgrades paid/forms_sent. */
export async function refreshBillingStatus(lead: any): Promise<BillingStatus | null> {
  const b = lead?.billing;
  if (!b?.shareToken || !b.status) return null;
  if (b.status !== 'pending') return b.status;
  const live = await getEffectiveInvoiceStatus(b.shareToken);
  if (!live.ok || !live.paid) return 'pending';
  await Lead.updateOne({ _id: lead._id }, { $set: { 'billing.status': 'paid', 'billing.paidAt': new Date(), 'billing.updatedAt': new Date() } } as any);
  lead.billing.status = 'paid';
  return 'paid';
}

/** The billing_note dynamic variable: one sentence telling the agent where the author is in billing. */
export function buildBillingNote(state: BillingStatus, amount: string, plan: string, totalAmount?: number): string {
  const note = baseBillingNote(state, amount, plan);
  if (!totalAmount) return note;
  const balance = balanceDue(totalAmount, Number(amount));
  return `${note} PART PAYMENT ONLY: $${amount} of a $${totalAmount} total, so $${balance} is still owed. Never say it is paid in full; our billing team arranges the balance.`;
}

function baseBillingNote(state: BillingStatus, amount: string, plan: string): string {
  const what = [plan, amount && `$${amount}`].filter(Boolean).join(', ');
  if (state === 'forms_sent') {
    return `PAYMENT COMPLETE (${what}) and the onboarding forms were already emailed. The author is a paying client: never re-sell, never mention price again. Welcome them warmly, help with any question or concern gracefully, remind them their dedicated project manager will be in touch after the forms are submitted.`;
  }
  if (state === 'paid') {
    return `PAYMENT COMPLETE (${what}) but the onboarding forms are NOT sent yet. Send them first, then welcome the author.`;
  }
  return `PAYMENT PENDING (${what}): an invoice was emailed and not paid yet. Never create a second invoice. If the author wants to finish paying, help them yourself: check the payment status with the saved billing share token and guide them through the payment page.`;
}

/** Clears the resume flag once the callback has been dialled. */
export async function clearBillingResume(leadId: any): Promise<void> {
  await Lead.updateOne({ _id: leadId }, { $set: { 'billing.resumeRequested': false } } as any).catch(() => null);
}

/** Opening line for a callback that was requested in the middle of billing. */
export function buildBillingCallbackGreeting(state: BillingStatus, name: string, advisor: string): string {
  if (state === 'pending') {
    return `Hi ${name}, it's ${advisor} from Marketing and Publishing House, calling you back as promised. Were you able to open the payment link?`;
  }
  return `Hi ${name}, it's ${advisor} from Marketing and Publishing House, calling you back. Great news, your payment came through, thank you! Is now still a good time?`;
}

/** Dynamic variables describing the author's billing state. Pass refresh to re-check a pending invoice live. */
export async function getBillingDynamicVars(lead: any, refresh = false): Promise<BillingDynamicVars> {
  const b = lead?.billing;
  if (!b?.shareToken || !b.status) return { ...EMPTY_BILLING_VARS };
  const state = (refresh ? await refreshBillingStatus(lead) : b.status) as BillingStatus;
  const amount = b.amount ? String(b.amount) : '';
  return {
    billing_state: state,
    billing_share_token: b.shareToken,
    billing_invoice_number: b.invoiceNumber || '',
    billing_amount: amount,
    billing_plan: b.plan || '',
    billing_note: buildBillingNote(state, amount, b.plan || '', b.totalAmount),
    billing_entry: 'none',
    share_token: b.shareToken,
  };
}
