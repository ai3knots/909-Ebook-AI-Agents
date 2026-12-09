import connectDB from '@/lib/mongodb';
import Lead, { type ILeadBilling } from '@/models/Lead';
import { getAuthorName, getErrorMessage } from '@/lib/shared';
import { getEffectiveInvoiceStatus } from './paymentStatus.service';
import { sendOnboardingForms } from './onboardingForms.service';
import { notifyProjectManagerForLead, unnotifiedPaidQuery } from './projectManagerEmail.service';

/**
 * Payments that land after the call (wire, ACH, check, or an author who pays later): watches invoices created
 * by the agent and emails the onboarding forms once one of them shows paid.
 */
const WATCH_DAYS = 30;
const BATCH = 40;
/** A payment confirmed moments ago may still be on the call, where the agent sends the forms itself. */
const CALL_GRACE_MS = 10 * 60 * 1000;

interface WatchedLead {
  _id: unknown;
  firstName?: string;
  lastName?: string;
  billing: ILeadBilling;
}

export interface SweepResult {
  checked: number;
  newlyPaid: number;
  formsSent: number;
  pmNotified: number;
  errors: string[];
}

function watchQuery(now: number) {
  return {
    'billing.autoForms': true,
    'billing.status': { $in: ['pending', 'paid'] },
    'billing.updatedAt': { $gte: new Date(now - WATCH_DAYS * 86400000) },
  };
}

/** The first of the latest and earlier links that shows paid, or null. */
async function findPaidToken(billing: ILeadBilling): Promise<string | null> {
  const tokens = [billing.shareToken, ...(billing.earlierTokens || [])].filter((t): t is string => Boolean(t));
  const statuses = await Promise.all(tokens.map((t) => getEffectiveInvoiceStatus(t)));
  const index = statuses.findIndex((s) => s.ok && s.paid);
  return index < 0 ? null : tokens[index];
}

async function markPaid(lead: WatchedLead, token: string): Promise<void> {
  const now = new Date();
  await Lead.updateOne(
    { _id: lead._id, 'billing.status': 'pending' } as object,
    { $set: { 'billing.status': 'paid', 'billing.shareToken': token, 'billing.paidAt': now, 'billing.updatedAt': now } }
  );
}

async function sendForms(lead: WatchedLead): Promise<boolean> {
  const b = lead.billing;
  const res = await sendOnboardingForms({
    name: getAuthorName(lead),
    email: b.email,
    share_token: b.shareToken,
    service_track: b.track,
  });
  if (!res.ok) throw new Error(res.error || 'Forms were not sent.');
  return Boolean(res.sent?.length);
}

async function processLead(lead: WatchedLead, now: number, result: SweepResult): Promise<void> {
  if (lead.billing.status === 'pending') {
    const token = await findPaidToken(lead.billing);
    if (!token) return;
    await markPaid(lead, token);
    result.newlyPaid += 1;
    await notifyProjectManagerForLead({ ...lead, billing: { ...lead.billing, shareToken: token, status: 'paid' } });
    return;
  }
  const paidAt = new Date(lead.billing.paidAt || 0).getTime();
  if (now - paidAt >= CALL_GRACE_MS && (await sendForms(lead))) result.formsSent += 1;
}

/** Retries the project manager email for paid clients it has not reached yet (e.g. the mail server was down). */
async function retryProjectManagerNotices(result: SweepResult): Promise<void> {
  const leads = await Lead.find(unnotifiedPaidQuery() as object).limit(BATCH).lean();
  for (const lead of leads) {
    if (await notifyProjectManagerForLead(lead)) result.pmNotified += 1;
  }
}

export async function sweepPendingPayments(now = Date.now()): Promise<SweepResult> {
  await connectDB();
  const leads = await Lead.find(watchQuery(now) as object).sort({ 'billing.updatedAt': -1 }).limit(BATCH).lean<WatchedLead[]>();
  const result: SweepResult = { checked: leads.length, newlyPaid: 0, formsSent: 0, pmNotified: 0, errors: [] };
  // One at a time on purpose: the payment API and the mail server are not hit in bursts.
  for (const lead of leads) {
    try {
      await processLead(lead, now, result);
    } catch (err) {
      result.errors.push(`${lead._id}: ${getErrorMessage(err)}`);
    }
  }
  await retryProjectManagerNotices(result).catch((err) => result.errors.push(`project manager email: ${getErrorMessage(err)}`));
  return result;
}
