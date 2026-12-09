import connectDB from '@/lib/mongodb';
import { getBrand } from '@/lib/brands';
import Lead from '@/models/Lead';
import { inngest } from '@/inngest/client';
import { isWithinLocalCallingHours, resolveUserIanaTimezone } from '@/lib/callRetryScheduler';
import {
  HUMAN_PPC_TRIGGER,
  parseClientWidgetMode,
  ppcOriginFromWidgetMode,
  shouldAutoCallForPpc,
  type PpcOrigin,
} from '@/lib/ppcOrigin';
import type { WidgetMode } from '@/lib/widgetControllerConfig';
import { getWidgetControllerConfigFast } from '@/services/widget/widgetController.service';

export interface PpcStamp {
  ppcOrigin: PpcOrigin;
  widgetModeAtCapture: WidgetMode;
}

export interface PpcCallDecision {
  queued: boolean;
  reason: string;
}

interface CallableLead {
  _id: unknown;
  phoneNumber: string;
  preferredTimezone?: string;
  ppcOrigin?: string | null;
  callStatus?: string;
  lastCalledAt?: Date | null;
  leadStanding?: string;
  brand?: string | null;
}

/**
 * Works out which widget was live for a website lead. The mode the page actually loaded (sent by
 * the form) wins; otherwise the Widget Controller's current mode is used.
 */
export async function resolvePpcStamp(clientWidgetMode?: unknown): Promise<PpcStamp> {
  const fromClient = parseClientWidgetMode(clientWidgetMode);
  const mode = fromClient || (await getWidgetControllerConfigFast()).activeWidget;
  return { ppcOrigin: ppcOriginFromWidgetMode(mode), widgetModeAtCapture: mode };
}

/** True when it is currently 8 AM – 8 PM in the lead's local timezone. */
export function isLeadInCallingHours(lead: Pick<CallableLead, 'phoneNumber' | 'preferredTimezone'>, now = new Date()): boolean {
  const tz = resolveUserIanaTimezone({
    preferredTimezone: lead.preferredTimezone,
    phoneNumber: lead.phoneNumber,
  });
  return isWithinLocalCallingHours(now, tz);
}

/**
 * Claims the lead for an automated call (only once, ever) and queues it on the outbound call worker.
 * The worker resolves agent credentials, the greeting scenario and failed-call retries.
 */
export async function queueLeadAiCall(leadId: string, triggerSource: string): Promise<boolean> {
  await connectDB();
  const claimed = await Lead.updateOne(
    { _id: leadId, recoveryCallAt: { $exists: false } },
    { $set: { recoveryCallAt: new Date(), callType: 'auto' } }
  );
  if (claimed.modifiedCount === 0) return false;

  await inngest.send({ name: 'calls/initiate', data: { leadId, triggerSource } });
  return true;
}

function getSkipReason(lead: CallableLead): string | null {
  if (!getBrand(lead.brand).capabilities.aiCallOnSignup) return 'brand_human_callback';
  if (!shouldAutoCallForPpc(lead.ppcOrigin)) return 'not_human_ppc';
  if (String(lead.leadStanding || 'open').toLowerCase() === 'dead') return 'lead_dead';
  if (lead.lastCalledAt || (lead.callStatus && lead.callStatus !== 'pending')) return 'already_called';
  if (!isLeadInCallingHours(lead)) return 'outside_calling_hours_recovery_sweep_will_dial';
  return null;
}

/**
 * Human PPC → AI call now (inside local calling hours). Bot PPC → tag only, because Alex's own
 * chat-to-call already dials when the visitor shares a number. Outside calling hours the lead stays
 * pending and the sign-up recovery sweep dials it once the window opens.
 */
export async function applyPpcCallPolicy(lead: CallableLead): Promise<PpcCallDecision> {
  const skip = getSkipReason(lead);
  if (skip) return { queued: false, reason: skip };

  const queued = await queueLeadAiCall(String(lead._id), HUMAN_PPC_TRIGGER);
  return { queued, reason: queued ? 'human_ppc_call_queued' : 'already_claimed' };
}
