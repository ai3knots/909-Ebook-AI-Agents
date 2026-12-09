import Lead from '@/models/Lead';
import { getAuthorName } from '@/lib/shared';
import * as t from '@/lib/mail/template';
import { balanceDue, formatUsd } from '@/lib/partPayment';
import { PROJECT_MANAGER_EMAIL } from '@/lib/projectManagerConfig';
import { resolveEmailIdentity } from '@/services/mail/emailIdentity.service';
import { sendBrandedEmail } from '@/services/mail/sendBrandedEmail';
import { findLeadByContact } from './billingState.service';

export interface PaidClient {
  name?: string;
  email: string;
  service_track?: string;
  formsSent?: string[];
}

type Row = [string, string];

function paymentRows(billing: any): Row[] {
  const { amount, totalAmount } = billing || {};
  const balance: Row[] = totalAmount && amount
    ? [['Plan total', formatUsd(totalAmount)], ['Balance still owed', formatUsd(balanceDue(totalAmount, amount))]]
    : [];
  return [
    ['Plan', billing?.plan || ''],
    ['Amount paid', amount ? formatUsd(amount) : ''],
    ...balance,
    ['Invoice number', billing?.invoiceNumber || ''],
    ['Payment method', billing?.paymentMethod || ''],
  ];
}

/** Everything the project manager needs to contact the client; empty values are left out. */
export function clientRows(client: PaidClient, lead: any): Row[] {
  const rows: Row[] = [
    ['Client', client.name?.trim() || (lead ? getAuthorName(lead) : '')],
    ['Email', client.email],
    ['Phone', lead?.phoneNumber || ''],
    ['Preferred time', [lead?.preferredCallbackTime, lead?.preferredTimezone].filter(Boolean).join(' ')],
    ['Service', client.service_track || lead?.billing?.track || ''],
    ['Book', lead?.bookTopic || ''],
    ['Writing stage', lead?.writingStage || ''],
    ...paymentRows(lead?.billing),
    ['Onboarding forms emailed', client.formsSent?.join(', ') || 'Not sent yet'],
  ];
  return rows.filter(([, value]) => value);
}

async function sendToProjectManager(client: PaidClient, lead: any): Promise<boolean> {
  const identity = await resolveEmailIdentity();
  const rows = clientRows(client, lead);
  const summary = String(lead?.lastCallSummary || lead?.callSummary || '').trim();
  const intro = 'This client has paid and is waiting to be connected with their project manager. Please reach out to them shortly.';
  const subject = `New paid client waiting to be connected: ${client.name?.trim() || client.email}`;
  const res = await sendBrandedEmail({
    identity,
    to: PROJECT_MANAGER_EMAIL,
    subject,
    html: t.renderEmailShell({
      identity,
      title: subject,
      previewLine: intro,
      body: [t.paragraph(intro), t.detailsBox(rows), summary ? t.sectionBox('Last call summary', t.paragraph(summary)) : ''].join('\n'),
    }),
    text: [intro, ...rows.map(([label, value]) => `${label}: ${value}`), summary && `Last call summary: ${summary}`].filter(Boolean).join('\n'),
  });
  if (!res.ok) console.warn('[projectManagerEmail] not sent:', res.error);
  return res.ok;
}

/** Claims the notice on the lead so it goes out once per invoice, even from the call and the sweep together. */
async function claimNotice(leadId: unknown): Promise<boolean> {
  const res = await Lead.updateOne(
    { _id: leadId, 'billing.pmNotifiedAt': null } as object,
    { $set: { 'billing.pmNotifiedAt': new Date() } }
  );
  return res.modifiedCount > 0;
}

/** Sends once per invoice; on a mail failure the claim is released so the next sweep retries. */
async function notifyOnce(client: PaidClient, lead: any): Promise<boolean> {
  const tracked = Boolean(lead?.billing?.shareToken);
  if (tracked && !(await claimNotice(lead._id))) return false;
  const sent = await sendToProjectManager(client, lead);
  if (!sent && tracked) await Lead.updateOne({ _id: lead._id }, { $unset: { 'billing.pmNotifiedAt': '' } });
  return sent;
}

/** Call only after payment is verified. Never throws: the author's forms must not depend on this email. */
export async function notifyProjectManager(client: PaidClient): Promise<void> {
  try {
    const lead: any = await findLeadByContact({ email: client.email });
    await notifyOnce(client, lead);
  } catch (err) {
    console.warn('[projectManagerEmail] failed:', err);
  }
}

/** For a lead whose invoice is verified paid (call check or background sweep). Never throws. */
export async function notifyProjectManagerForLead(lead: any): Promise<boolean> {
  try {
    const email = lead?.billing?.email || lead?.email;
    if (!email) return false;
    const formsSent = lead.billing?.status === 'forms_sent' ? ['Yes'] : undefined;
    return await notifyOnce({ name: getAuthorName(lead), email, service_track: lead.billing?.track, formsSent }, lead);
  } catch (err) {
    console.warn('[projectManagerEmail] failed:', err);
    return false;
  }
}

/** After a live status check shows this invoice paid. */
export async function notifyProjectManagerByToken(shareToken: string): Promise<void> {
  if (!shareToken) return;
  const lead = await Lead.findOne({ 'billing.shareToken': shareToken }).lean().catch(() => null);
  if (lead) await notifyProjectManagerForLead(lead);
}

/** Paid clients from this date on are covered by the retry sweep (earlier ones were handled by hand). */
export const PM_NOTICE_START = new Date('2026-12-07T00:00:00Z');

/** Paid clients whose project manager email has not gone out yet (e.g. the mail server was down). */
export function unnotifiedPaidQuery() {
  return {
    'billing.status': { $in: ['paid', 'forms_sent'] },
    'billing.pmNotifiedAt': null,
    $or: [{ 'billing.paidAt': { $gte: PM_NOTICE_START } }, { 'billing.formsSentAt': { $gte: PM_NOTICE_START } }],
  };
}
