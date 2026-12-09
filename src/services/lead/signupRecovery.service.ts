import connectDB from '@/lib/mongodb';
import Lead from '@/models/Lead';
import { SIGNUP_RECOVERY_TRIGGER } from '@/lib/ppcOrigin';
import { isLeadInCallingHours, queueLeadAiCall } from './ppcCallPolicy.service';
import { brandsWithCapabilityFilter } from '@/lib/shared/brandFilter';

/** Leads dialed per sweep run, so the agent line and ElevenLabs are never flooded. */
export const SIGNUP_RECOVERY_BATCH_SIZE = 10;
/** Sign-ups older than this are treated as cold and left for a human. */
export const SIGNUP_RECOVERY_MAX_AGE_DAYS = 30;
/** Gives the instant Human PPC call (made when the form is submitted) time to claim the lead first. */
const SIGNUP_RECOVERY_GRACE_MS = 2 * 60 * 1000;
/** Candidates read per run; most are filtered out by their local calling hours. */
const CANDIDATE_SCAN_LIMIT = 100;

const CRM_MANUAL_SIGNUP_FORM = 'CRM Manual Sign Up Entry';

export interface SignupRecoveryResult {
  scanned: number;
  queued: number;
  outsideHours: number;
}

/**
 * Public website sign-ups that never got any call. Bot PPC sign-ups are excluded (Alex handled
 * them); sign-ups typed into the CRM by staff with "manual" call type are left to staff.
 */
export function buildSignupRecoveryFilter(now = new Date()): Record<string, unknown> {
  const oldest = new Date(now.getTime() - SIGNUP_RECOVERY_MAX_AGE_DAYS * 24 * 60 * 60 * 1000);
  const newest = new Date(now.getTime() - SIGNUP_RECOVERY_GRACE_MS);
  return {
    $or: [{ leadSource: 'signup_form' }, { source: 'Website Sign Up' }],
    'signupMetadata.formName': { $ne: CRM_MANUAL_SIGNUP_FORM },
    ppcOrigin: { $ne: 'bot_ppc' },
    callStatus: 'pending',
    lastCalledAt: { $exists: false },
    recoveryCallAt: { $exists: false },
    leadStanding: { $ne: 'dead' },
    createdAt: { $gte: oldest, $lte: newest },
    // Lead-only brands (human call-back) are never dialled by the AI.
    ...brandsWithCapabilityFilter('aiCallOnSignup'),
  };
}

/**
 * Dials up to one batch of never-called sign-ups that are inside their local 8 AM – 8 PM window,
 * freshest first (they have the best chance of picking up).
 */
export async function runSignupRecoverySweep(
  batchSize = SIGNUP_RECOVERY_BATCH_SIZE
): Promise<SignupRecoveryResult> {
  await connectDB();
  const now = new Date();
  const candidates = await Lead.find(buildSignupRecoveryFilter(now))
    .select('_id phoneNumber preferredTimezone')
    .sort({ createdAt: -1 })
    .limit(CANDIDATE_SCAN_LIMIT)
    .lean();

  const inHours = candidates.filter((lead) => isLeadInCallingHours(lead, now));
  const results = await Promise.all(
    inHours
      .slice(0, batchSize)
      .map((lead) => queueLeadAiCall(String(lead._id), SIGNUP_RECOVERY_TRIGGER))
  );

  return {
    scanned: candidates.length,
    queued: results.filter(Boolean).length,
    outsideHours: candidates.length - inHours.length,
  };
}

export interface SignupPpcStats {
  humanPpc: number;
  botPpc: number;
  awaitingRecovery: number;
  autoCalled: number;
}

/** Counts for the Sign Up Leads dashboard (one parallel round-trip). */
export async function getSignupPpcStats(): Promise<SignupPpcStats> {
  await connectDB();
  const signupFilter = { $or: [{ leadSource: 'signup_form' }, { source: 'Website Sign Up' }] };
  const [humanPpc, botPpc, awaitingRecovery, autoCalled] = await Promise.all([
    Lead.countDocuments({ ...signupFilter, ppcOrigin: 'human_ppc' }),
    Lead.countDocuments({ ...signupFilter, ppcOrigin: 'bot_ppc' }),
    Lead.countDocuments(buildSignupRecoveryFilter()),
    Lead.countDocuments({ ...signupFilter, recoveryCallAt: { $exists: true } }),
  ]);
  return { humanPpc, botPpc, awaitingRecovery, autoCalled };
}
