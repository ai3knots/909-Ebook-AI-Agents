/**
 * Hands a lead from the AI caller to the sales team (rules: src/lib/handoff/handoffRules.ts).
 *
 * Called after every failed call (scheduleFailedCallAutoRetry). Once a lead is handed over
 * (state bot_done or claimed) the bot never auto-dials it again; a person calls it from the
 * Sales Queue. Manual calls from the dashboard and calls the author asks for in chat still work.
 */
import connectDB from '@/lib/mongodb';
import LeadModel from '@/models/Lead';
import CallLogModel from '@/models/CallLog';
import { inngest } from '@/inngest/client';
import { createSystemNotification } from '@/lib/notifications';
import { getAuthorName } from '@/lib/shared';
import { docBrand } from '@/lib/shared/brandFilter';
import {
  evaluateHandoff,
  HANDOFF_PRIORITY,
  HANDOFF_REASON_LABEL,
  type HandoffCall,
  type HandoffDecision,
  type HandoffReason,
} from '@/lib/handoff/handoffRules';

/** States in which the bot keeps its hands off the lead. */
export const ACTIVE_HANDOFF_STATES = ['bot_done', 'claimed'] as const;
/** The most recent calls are enough to see any streak. */
const CALL_WINDOW = 20;

export function isHandedOff(lead: { handoff?: { state?: string | null } | null } | null | undefined): boolean {
  return (ACTIVE_HANDOFF_STATES as readonly string[]).includes(String(lead?.handoff?.state || ''));
}

/** The lead fields hand-off needs (a Mongoose doc or a lean object). */
export interface HandoffLead {
  _id: unknown;
  firstName?: string;
  lastName?: string;
  phoneNumber?: string;
  brand?: unknown;
  stayOpenApprovedAt?: Date | string | null;
  handoff?: { state?: string | null } | null;
}

type CallRow = HandoffCall & { _id: unknown; failureVerdict?: string | null; createdAt?: Date };

/** Newest-first calls since the lead was last approved to stay open (or reopened). */
async function loadRecentCalls(lead: HandoffLead): Promise<CallRow[]> {
  const cutoff = lead.stayOpenApprovedAt ? new Date(lead.stayOpenApprovedAt) : null;
  return CallLogModel.find({ leadId: String(lead._id), ...(cutoff ? { createdAt: { $gt: cutoff } } : {}) })
    .select('callStatus callOutcome callDurationSecs sipCode callErrorReason failureVerdict createdAt')
    .sort({ createdAt: -1 })
    .limit(CALL_WINDOW)
    .lean() as unknown as Promise<CallRow[]>;
}

function describeLastFailure(call: CallRow | undefined, failureText?: string): string {
  const text = call?.failureVerdict || call?.callErrorReason || failureText || call?.callOutcome || '';
  return String(text).replace(/\s+/g, ' ').trim().slice(0, 280);
}

/** Decide for a lead from its stored calls; the just-failed call is marked so it always counts. */
export async function decideHandoff(
  lead: HandoffLead,
  current?: { callLogId?: string; failureText?: string }
): Promise<HandoffDecision & { lastFailure: string }> {
  const calls = await loadRecentCalls(lead);
  const marked = calls.map((c) =>
    current?.callLogId && String(c._id) === current.callLogId
      ? { ...c, isCurrentFailure: true, failureText: current.failureText }
      : c
  );
  return { ...evaluateHandoff(marked), lastFailure: describeLastFailure(calls[0], current?.failureText) };
}

/** Flag the lead for sales, stop the bot's scheduled calls and tell the team. Idempotent. */
export async function markBotDone(
  lead: HandoffLead,
  decision: HandoffDecision & { reason: HandoffReason; lastFailure: string }
): Promise<boolean> {
  const res = await LeadModel.updateOne(
    { _id: String(lead._id), 'handoff.state': { $nin: [...ACTIVE_HANDOFF_STATES] } },
    {
      $set: {
        handoff: {
          state: 'bot_done',
          reason: decision.reason,
          priority: HANDOFF_PRIORITY[decision.reason],
          unconnectedStreak: decision.unconnectedStreak,
          sip603Streak: decision.sip603Streak,
          lastFailure: decision.lastFailure,
          at: new Date(),
        },
        followUpStatus: 'handed_to_sales',
        stayOpenApprovalRequired: false,
      },
      $unset: { activeScheduleToken: '', callDelayMinutes: '' },
    }
  );
  if (res.modifiedCount === 0) return false;

  const leadId = String(lead._id);
  await Promise.all([
    inngest.send({ name: 'calls/cancel-scheduled', data: { leadId } }).catch(() => null),
    notifyHandoff(lead, decision.reason, decision.lastFailure),
  ]);
  console.log(`🤝 [Handoff] Lead ${leadId} handed to sales: ${decision.reason}`);
  return true;
}

async function notifyHandoff(lead: HandoffLead, reason: HandoffReason, lastFailure: string) {
  const name = getAuthorName(lead) || 'Author';
  await createSystemNotification({
    type: 'call_failed',
    severity: reason === 'sip_603' ? 'error' : 'warning',
    title: `Sales Queue: ${name} needs a human call`,
    message: `${HANDOFF_REASON_LABEL[reason]}. ${lead.phoneNumber || ''}${lastFailure ? ` · ${lastFailure}` : ''}`.slice(0, 400),
    leadId: String(lead._id),
    linkUrl: '/sales-queue',
    brand: docBrand(lead),
    metadata: { handoff: reason, phoneNumber: lead.phoneNumber },
    dedupeKey: `sales_handoff:${String(lead._id)}:${reason}`,
  });
}

/**
 * Run after a failed call. Returns the hand-off reason when the lead was (or already is) with
 * sales, so the caller must not schedule another bot call; null when the bot may keep trying.
 */
export async function handOffIfBotIsDone(
  lead: HandoffLead,
  current?: { callLogId?: string; failureText?: string }
): Promise<HandoffReason | 'already_handed_off' | null> {
  if (isHandedOff(lead)) return 'already_handed_off';
  try {
    await connectDB();
    const decision = await decideHandoff(lead, current);
    if (!decision.reason) return null;
    await markBotDone(lead, { ...decision, reason: decision.reason });
    return decision.reason;
  } catch (error) {
    console.error('[Handoff] Could not evaluate lead hand-off:', error);
    return null;
  }
}
