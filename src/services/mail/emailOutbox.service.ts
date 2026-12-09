import connectDB from '@/lib/mongodb';
import { getErrorMessage } from '@/lib/shared';
import { createSystemNotification } from '@/lib/notifications';
import EmailOutbox, { type EmailOutboxStatus, type IEmailOutbox } from '@/models/EmailOutbox';
import { deliverProposalToolEmail, resolveTargetPlan, type ProposalToolBody } from './proposalToolEmail.service';

/**
 * Guaranteed delivery for the voice agent's send_email (plan roadmap) tool. Every successful send is logged;
 * every failed one (seen by the route, or found after the call in the transcript) is retried every few minutes
 * until it goes out. People are alerted in the CRM when it keeps failing.
 */
const RETRY_EVERY_MS = 5 * 60 * 1000;
const ALERT_AFTER_ATTEMPTS = 3;
const GIVE_UP_AFTER_MS = 24 * 60 * 60 * 1000;
const BATCH = 20;
const cleanPayload = (body: ProposalToolBody) =>
  Object.fromEntries(Object.entries(body || {}).filter(([k]) => !k.startsWith('system__')));
const planOf = (p: ProposalToolBody) => resolveTargetPlan(p.plan, p.subject, p.message);
const recipient = (p: ProposalToolBody) => String(p.to || '').trim().toLowerCase();

/** True when the same plan email to this person was sent, or is already queued, since `since`. */
export async function alreadyHandled(payload: ProposalToolBody, since: Date, statuses: EmailOutboxStatus[]): Promise<boolean> {
  const rows = await EmailOutbox.find({ to: recipient(payload), status: { $in: statuses }, createdAt: { $gte: since } })
    .select('payload')
    .lean();
  return rows.some((r) => planOf(r.payload) === planOf(payload));
}

export async function logProposalSent(body: ProposalToolBody, refId?: string): Promise<void> {
  try {
    await connectDB();
    await EmailOutbox.create({ to: recipient(body), payload: cleanPayload(body), status: 'sent', source: 'sent_log', sentAt: new Date(), refId });
  } catch (err) {
    console.warn('[emailOutbox] could not log a sent email:', getErrorMessage(err));
  }
}

export async function queueProposalRetry(
  body: ProposalToolBody,
  error: string,
  source: 'route' | 'post_call',
  extra: { conversationId?: string; dedupeKey?: string } = {}
): Promise<boolean> {
  try {
    await connectDB();
    await EmailOutbox.create({
      to: recipient(body), payload: cleanPayload(body), status: 'pending', source, lastError: error,
      nextAttemptAt: new Date(Date.now() + 60 * 1000), ...extra,
    });
    return true;
  } catch (err) {
    if (String((err as any)?.code) === '11000') return false; // already queued
    console.error('[emailOutbox] could not queue a failed email:', getErrorMessage(err));
    return false;
  }
}

async function alertTeam(job: IEmailOutbox, final: boolean) {
  const p = job.payload || {};
  await createSystemNotification({
    type: 'system',
    severity: 'error',
    title: final ? `Plan email could NOT be delivered to ${job.to}` : `Plan email to ${job.to} keeps failing`,
    message: `${final ? 'Gave up after 24 hours.' : `Tried ${job.attempts} times, still retrying every 5 minutes.`} Plan: ${p.plan || 'all'}${p.price ? ` (${p.price})` : ''}. Client: ${p.name || 'unknown'}. Last error: ${job.lastError || 'unknown'}. Please send it by hand if needed.`,
    dedupeKey: `email_outbox:${job._id}:${final ? 'final' : 'retrying'}`,
    metadata: { to: job.to, conversationId: job.conversationId },
  });
}

async function retryJob(job: IEmailOutbox, now: number): Promise<'sent' | 'failed'> {
  if (await alreadyHandled(job.payload, new Date(job.createdAt.getTime() - 30 * 60 * 1000), ['sent'])) {
    await EmailOutbox.updateOne({ _id: job._id }, { $set: { status: 'sent', sentAt: new Date(), lastError: 'already sent' } });
    return 'sent';
  }
  const res = await deliverProposalToolEmail(job.payload);
  if (res.success) {
    await EmailOutbox.updateOne({ _id: job._id }, { $set: { status: 'sent', sentAt: new Date(), refId: res.refId }, $inc: { attempts: 1 } });
    return 'sent';
  }
  const attempts = job.attempts + 1;
  const giveUp = now - job.createdAt.getTime() >= GIVE_UP_AFTER_MS;
  const update = { attempts, lastError: res.error || res.message, nextAttemptAt: new Date(now + RETRY_EVERY_MS), ...(giveUp ? { status: 'gave_up' } : {}) };
  await EmailOutbox.updateOne({ _id: job._id }, { $set: update });
  if (giveUp || attempts === ALERT_AFTER_ATTEMPTS) await alertTeam({ ...job, ...update } as IEmailOutbox, giveUp);
  return 'failed';
}

/** Background job: retries every due email. One at a time, so the mail server is not hit in bursts. */
export async function processEmailOutbox(now = Date.now()) {
  await connectDB();
  const jobs = await EmailOutbox.find({ status: 'pending', nextAttemptAt: { $lte: new Date(now) } }).sort({ nextAttemptAt: 1 }).limit(BATCH).lean<IEmailOutbox[]>();
  const result = { due: jobs.length, sent: 0, failed: 0, errors: [] as string[] };
  for (const job of jobs) {
    try {
      result[await retryJob(job, now)] += 1;
    } catch (err) {
      result.errors.push(`${job._id}: ${getErrorMessage(err)}`);
    }
  }
  return result;
}
