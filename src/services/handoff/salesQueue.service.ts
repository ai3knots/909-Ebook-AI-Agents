/**
 * Sales Queue: leads the AI caller handed over (see salesHandoff.service.ts), for a person to call.
 * 603 (carrier-blocked) leads come first, then unreachable ones, oldest hand-off first.
 */
import connectDB from '@/lib/mongodb';
import LeadModel, { type ILead, type ILeadHandoff } from '@/models/Lead';
import { fail, getAuthorName, ok, type ActionResult } from '@/lib/shared';
import { brandFilter } from '@/lib/shared/brandFilter';
import type { BrandKey } from '@/lib/brands';
import { HANDOFF_REASON_LABEL, type HandoffReason } from '@/lib/handoff/handoffRules';
import { updateLeadStanding } from '@/services/lead/leadCrud.service';

/** Closed leads stay visible this long, so the team can see what was done. */
const CLOSED_VISIBLE_DAYS = 14;

export interface SalesQueueItem {
  leadId: string;
  name: string;
  phoneNumber: string;
  email?: string;
  leadSource?: string;
  bookTopic?: string;
  state: 'bot_done' | 'claimed' | 'closed';
  reason: string;
  reasonLabel: string;
  priority: number;
  unconnectedStreak: number;
  sip603Streak: number;
  lastFailure?: string;
  handedOverAt: string;
  claimedBy?: string;
  claimedAt?: string;
  closedAs?: string;
}

type QueueLead = ILead & { _id: unknown; name?: string };

function toItem(lead: QueueLead): SalesQueueItem {
  const h = (lead.handoff || {}) as Partial<ILeadHandoff>;
  return {
    leadId: String(lead._id),
    name: getAuthorName(lead),
    phoneNumber: lead.phoneNumber || '',
    email: lead.email || undefined,
    leadSource: lead.leadSource || lead.source || undefined,
    bookTopic: lead.bookTopic || undefined,
    state: h.state as SalesQueueItem['state'],
    reason: h.reason || '',
    reasonLabel: HANDOFF_REASON_LABEL[h.reason as HandoffReason] || h.reason || '',
    priority: h.priority ?? 9,
    unconnectedStreak: h.unconnectedStreak ?? 0,
    sip603Streak: h.sip603Streak ?? 0,
    lastFailure: h.lastFailure || undefined,
    handedOverAt: new Date(h.at || lead.updatedAt).toISOString(),
    claimedBy: h.claimedBy || undefined,
    claimedAt: h.claimedAt ? new Date(h.claimedAt).toISOString() : undefined,
    closedAs: h.closedAs || undefined,
  };
}

export async function listSalesQueue(brand: BrandKey): Promise<SalesQueueItem[]> {
  await connectDB();
  const closedSince = new Date(Date.now() - CLOSED_VISIBLE_DAYS * 24 * 60 * 60 * 1000);
  const leads = await LeadModel.find({
    $and: [
      brandFilter(brand),
      {
        $or: [
          { 'handoff.state': { $in: ['bot_done', 'claimed'] } },
          { 'handoff.state': 'closed', 'handoff.closedAt': { $gte: closedSince } },
        ],
      },
    ],
  } as Record<string, unknown>)
    .select('firstName lastName name phoneNumber email leadSource source bookTopic handoff updatedAt')
    .sort({ 'handoff.priority': 1, 'handoff.at': 1 })
    .lean();
  return (leads as unknown as QueueLead[]).map(toItem);
}

/** A salesperson takes the lead. Fails if someone else already claimed it. */
export async function claimSalesLead(leadId: string, userEmail: string): Promise<ActionResult> {
  await connectDB();
  const res = await LeadModel.updateOne(
    { _id: leadId, 'handoff.state': 'bot_done' },
    { $set: { 'handoff.state': 'claimed', 'handoff.claimedBy': userEmail, 'handoff.claimedAt': new Date() } }
  );
  return res.modifiedCount > 0 ? ok() : fail('This lead was already claimed or is no longer in the queue.');
}

/** Finish a hand-off: "dead" also marks the lead Dead; "handled" just closes it in the queue. */
export async function closeSalesLead(leadId: string, closedAs: 'dead' | 'handled'): Promise<ActionResult> {
  await connectDB();
  const res = await LeadModel.updateOne(
    { _id: leadId, 'handoff.state': { $in: ['bot_done', 'claimed'] } },
    { $set: { 'handoff.state': 'closed', 'handoff.closedAs': closedAs, 'handoff.closedAt': new Date() } }
  );
  if (res.modifiedCount === 0) return fail('This lead is no longer open in the queue.');
  if (closedAs === 'dead') {
    const standing = await updateLeadStanding(leadId, 'dead');
    if (!standing.success) return standing;
  }
  return ok();
}
