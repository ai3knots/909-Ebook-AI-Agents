import type { Types } from 'mongoose';
import connectDB from '@/lib/mongodb';
import ChatLogModel from '@/models/ChatLog';
import CallLogModel from '@/models/CallLog';
import FollowUpModel, { IFollowUp } from '@/models/FollowUp';
import { getFollowUpSettings, ResolvedFollowUpSettings } from '@/lib/followUp/config';
import {
  evaluateEligibility,
  FollowUpChannel,
  FollowUpChatSnapshot,
  FollowUpMode,
  FollowUpStateSnapshot,
  isVoiceCallLead,
} from '@/lib/followUp/eligibility';
import { generateFollowUp } from '@/lib/followUp/generate';
import { buildDraftInput } from '@/lib/followUp/generation';
import { loadSeenUpTo } from '@/lib/followUp/receipts';

const HOUR_MS = 60 * 60 * 1000;
/** A claim older than this is considered abandoned (e.g. the function crashed mid-run). */
const STALE_CLAIM_MS = 15 * 60 * 1000;
const MAX_ATTEMPTS = 3;
/** Safety limit on chats loaded per sweep. */
const CANDIDATE_LIMIT = 300;

export interface SweepReport {
  ranAt: string;
  mode: FollowUpMode;
  /** Why the whole sweep was skipped, if it was. */
  haltedReason?: string;
  scanned: number;
  generated: number;
  /** Counts per eligibility / outcome reason. */
  outcomes: Record<string, number>;
}

/** Shape of the lean ChatLog documents this sweep loads (see loadCandidates). */
export interface CandidateLead {
  _id: Types.ObjectId;
  firstName?: string;
  lastName?: string;
  phoneNumber?: string;
  bookTopic?: string;
  writingStage?: string;
  callStatus?: string;
  leadStanding?: 'open' | 'closed' | 'dead';
  elevenlabsConversationId?: string;
}

export interface CandidateChat {
  _id: Types.ObjectId;
  platform: FollowUpChannel;
  senderPsid: string;
  agentEnabled?: boolean;
  chatStatus?: string;
  chatOutcome?: string;
  chatSummary?: string;
  conversationStage?: string;
  updatedAt: Date;
  messages?: FollowUpChatSnapshot['messages'];
  leadId?: CandidateLead | Types.ObjectId | null;
  rawWebhookPayload?: { analysis?: { summary?: string }; visitor?: unknown };
}

function isMongoDuplicateKey(error: unknown): boolean {
  return (error as { code?: number } | null)?.code === 11000;
}

function tally(report: SweepReport, key: string) {
  report.outcomes[key] = (report.outcomes[key] || 0) + 1;
}

function lastMessageMs(messages: Array<{ timestamp?: Date | string | null }>): number | null {
  const ts = messages[messages.length - 1]?.timestamp;
  const ms = ts ? new Date(ts).getTime() : NaN;
  return Number.isNaN(ms) ? null : ms;
}

/**
 * Find candidate chats cheaply. `updatedAt` is only a coarse pre-filter (it can be bumped
 * by summaries); the precise timing decision is made from message timestamps.
 */
async function loadCandidates(settings: ResolvedFollowUpSettings, now: Date) {
  const channels = (Object.keys(settings.channels) as FollowUpChannel[]).filter(
    (c) => settings.channels[c]
  );
  // Only chats inside Meta's messaging window that are at least as old as the earliest possible due time.
  const minAgeMs = Math.min(settings.unseenAfterHours, settings.seenAfterHours) * HOUR_MS;
  const oldest = new Date(now.getTime() - settings.messagingWindowHours * HOUR_MS);
  const newest = new Date(now.getTime() - minAgeMs);
  const floor =
    settings.goLiveAt && settings.goLiveAt > oldest ? settings.goLiveAt : oldest;

  const filter: Record<string, unknown> = {
    platform: { $in: channels },
    updatedAt: { $gte: floor, $lte: newest },
    'messages.0': { $exists: true },
  };
  if (settings.allowlistPsids.length > 0) filter.senderPsid = { $in: settings.allowlistPsids };

  return ChatLogModel.find(filter)
    .select(
      'platform senderPsid agentEnabled chatStatus chatOutcome updatedAt messages chatSummary conversationStage leadId rawWebhookPayload.analysis rawWebhookPayload.visitor'
    )
    .populate('leadId', 'firstName lastName phoneNumber bookTopic writingStage callStatus leadStanding elevenlabsConversationId')
    .sort({ updatedAt: 1 })
    .limit(CANDIDATE_LIMIT)
    .lean();
}

/** Atomically take ownership of a chat's follow-up record. Returns null if someone else holds it. */
async function claim(chat: CandidateChat, now: Date): Promise<IFollowUp | null> {
  const staleBefore = new Date(now.getTime() - STALE_CLAIM_MS);
  try {
    return await FollowUpModel.findOneAndUpdate(
      {
        chatLogId: chat._id,
        $or: [
          { status: 'pending' },
          { status: 'claimed', claimedAt: { $lt: staleBefore } },
          { status: 'failed', attempts: { $lt: MAX_ATTEMPTS } },
        ],
      },
      {
        $set: { status: 'claimed', claimedAt: now },
        $inc: { attempts: 1 },
        $setOnInsert: {
          senderPsid: chat.senderPsid,
          platform: chat.platform,
          step: 0,
          optedOut: false,
          cycleStartedAt: now,
        },
      },
      { upsert: true, new: true }
    );
  } catch (error: unknown) {
    // Duplicate key: the record exists but is claimed, cancelled or completed.
    if (isMongoDuplicateKey(error)) return null;
    throw error;
  }
}

async function recordTerminal(chat: CandidateChat, reason: string, now: Date) {
  try {
    await FollowUpModel.findOneAndUpdate(
      { chatLogId: chat._id, status: { $in: ['pending', 'failed'] } },
      {
        $set: {
          status: 'cancelled',
          stopReason: reason,
          optedOut: reason === 'stop_requested' || reason === 'opted_out',
          lastDecision: { reason, at: now },
        },
        $setOnInsert: {
          senderPsid: chat.senderPsid,
          platform: chat.platform,
          step: 0,
          cycleStartedAt: now,
        },
      },
      { upsert: true }
    );
  } catch (error: unknown) {
    if (!isMongoDuplicateKey(error)) throw error; // already cancelled/completed/claimed: nothing to do
  }
}

export function toSnapshot(
  chat: CandidateChat,
  leadHasCallHistory: boolean,
  seenUpTo?: Date | null
): FollowUpChatSnapshot {
  return {
    platform: chat.platform,
    senderPsid: chat.senderPsid,
    agentEnabled: chat.agentEnabled,
    chatStatus: chat.chatStatus,
    chatOutcome: chat.chatOutcome,
    updatedAt: chat.updatedAt,
    messages: chat.messages || [],
    leadHasCallHistory,
    seenUpTo: seenUpTo ?? null,
  };
}

export function toState(doc?: IFollowUp | null): FollowUpStateSnapshot {
  if (!doc) return { step: 0 };
  return {
    step: doc.step,
    status: doc.status,
    optedOut: doc.optedOut,
    firstSentAt: doc.first?.sentAt ?? null,
  };
}

/**
 * Fail-safe pass: automatically sends unanswered, unreviewed high-confidence drafts
 * whose Meta 24-hour messaging window has entered its last hour (<= lastHourWindowMinutes, default 60 min).
 * Strictly skips any draft with a caution flag or friction.
 */
async function sweepLastHourDrafts(
  settings: ResolvedFollowUpSettings,
  now: Date,
  report: SweepReport
) {
  if (!settings.lastHourAutoSendEnabled || settings.mode !== 'draft' || settings.circuitOpen) {
    return;
  }

  const { autoSendLastHourDraft } = await import('@/lib/followUp/drafts');

  // Find candidate drafts waiting for approval that have no caution flag and are on step 0
  const records = await FollowUpModel.find({
    status: 'pending',
    step: 0,
    'first.text': { $exists: true, $ne: '' },
    'first.sentAt': { $exists: false },
    'first.dryRun': { $ne: true },
    $or: [
      { 'first.caution': { $exists: false } },
      { 'first.caution': null },
      { 'first.caution': '' },
    ],
  })
    .sort({ updatedAt: -1 })
    .limit(50)
    .lean();

  for (const record of records) {
    if ((report.outcomes['last_hour_auto_sent'] || 0) >= settings.maxSendsPerRun) {
      tally(report, 'run_cap_reached');
      break;
    }

    try {
      // Dead-lead guard: never auto-send last-hour follow-up when linked lead is marked dead
      const chatDoc = (await ChatLogModel.findById(record.chatLogId)
        .select('leadId')
        .populate('leadId', 'leadStanding')
        .lean()) as { leadId?: { leadStanding?: string } | null } | null;
      if (String(chatDoc?.leadId?.leadStanding || 'open').toLowerCase() === 'dead') {
        tally(report, 'last_hour_skip_lead_dead');
        continue;
      }

      const res = await autoSendLastHourDraft({ chatId: String(record.chatLogId) });
      if (res.success) {
        tally(report, 'last_hour_auto_sent');
        console.log(`🚀 [FollowUpSweep] Auto-sent last-hour follow-up for chat ${record.chatLogId}`);
      } else if (res.skipped) {
        tally(report, `last_hour_skip_${res.reason || 'unknown'}`);
      } else if (res.error) {
        tally(report, 'last_hour_auto_send_error');
        console.warn(`⚠️ [FollowUpSweep] Failed to auto-send last-hour follow-up for chat ${record.chatLogId}:`, res.error);
      }
    } catch (err: unknown) {
      console.error(`❌ [FollowUpSweep] Error in autoSendLastHourDraft for chat ${record.chatLogId}:`, err);
      tally(report, 'last_hour_auto_send_error');
    }
  }
}

/**
 * Run one follow-up sweep.
 *
 * Generates and stores drafts for quiet chats. In addition, when in "draft" mode and last-hour
 * fail-safe is enabled, it automatically sends high-confidence drafts that entered the final hour
 * without human review.
 */
export async function runFollowUpSweep(now: Date = new Date()): Promise<SweepReport> {
  const settings = await getFollowUpSettings();
  const report: SweepReport = {
    ranAt: now.toISOString(),
    mode: settings.mode,
    scanned: 0,
    generated: 0,
    outcomes: {},
  };

  if (settings.circuitOpen) {
    report.haltedReason = `circuit_open: ${settings.circuitReason || 'unknown'}`;
    return report;
  }
  if (!settings.channels.messenger && !settings.channels.instagram) {
    report.haltedReason = 'all_channels_disabled';
    return report;
  }
  if (settings.mode === 'auto') {
    console.warn('⚠️ [FollowUp] mode "auto" requested but automatic sending is not enabled; running as dry_run.');
  }
  const surfaceDrafts = settings.mode === 'draft';

  await connectDB();

  // Fail-safe pass: auto-send unreviewed high-confidence drafts in their last hour
  if (settings.mode === 'draft' && settings.lastHourAutoSendEnabled !== false && !settings.circuitOpen) {
    await sweepLastHourDrafts(settings, now, report);
  }

  const chats = (await loadCandidates(settings, now)) as unknown as CandidateChat[];
  report.scanned = chats.length;
  if (chats.length === 0) {
    console.log(`📋 [FollowUp] Sweep complete: ${JSON.stringify(report)}`);
    return report;
  }

  const populatedLead = (chat: CandidateChat): CandidateLead | null =>
    chat.leadId && typeof chat.leadId === 'object' && 'callStatus' in chat.leadId
      ? (chat.leadId as CandidateLead)
      : null;

  // Existing follow-up records, voice-call history and "seen" receipts, fetched in bulk.
  const chatIds = chats.map((c) => c._id);
  const [records, callLeadIds, seenByChat] = await Promise.all([
    FollowUpModel.find({ chatLogId: { $in: chatIds } }),
    settings.excludeVoiceCallLeads
      ? CallLogModel.distinct('leadId', {
          leadId: {
            $in: chats
              .map((c) => populatedLead(c)?._id)
              .filter((id): id is Types.ObjectId => Boolean(id)),
          },
        })
      : Promise.resolve([]),
    loadSeenUpTo(chats),
  ]);
  const recordByChat = new Map(records.map((r) => [String(r.chatLogId), r]));
  const leadsWithCalls = new Set(callLeadIds.map(String));

  for (const chat of chats) {
    if (report.generated >= settings.maxSendsPerRun) {
      tally(report, 'run_cap_reached');
      break;
    }

    try {
      const lead = populatedLead(chat);
      const record = recordByChat.get(String(chat._id)) || null;

      // Dead-lead guard: skip all automated follow-up sweeps for dead leads
      if (String(lead?.leadStanding || 'open').toLowerCase() === 'dead') {
        tally(report, 'lead_dead');
        if (!record || record.status === 'pending' || record.status === 'failed') {
          await recordTerminal(chat, 'lead_dead', now);
        }
        continue;
      }

      const leadHasCallHistory = isVoiceCallLead(lead, Boolean(lead && leadsWithCalls.has(String(lead._id))));
      const seenUpTo = seenByChat.get(`${chat.platform}:${chat.senderPsid}`) ?? null;
      const verdict = evaluateEligibility(
        toSnapshot(chat, leadHasCallHistory, seenUpTo),
        toState(record),
        settings,
        now
      );

      if (!verdict.eligible || !verdict.step) {
        tally(report, verdict.reason);
        // Persist cycle-ending verdicts once; records already cancelled/completed are left alone.
        if (verdict.terminal && (!record || record.status === 'pending' || record.status === 'failed')) {
          await recordTerminal(chat, verdict.reason, now);
        }
        continue;
      }

      const stepKey = verdict.step === 1 ? 'first' : 'second';
      const existingDraft = record?.[stepKey];
      const lastMs = lastMessageMs(chat.messages || []);
      // Reuse a draft only if it is newer than the last message and, when drafts must be
      // visible, was not generated hidden (a dry-run draft is regenerated once on switching).
      if (
        existingDraft?.text &&
        existingDraft.generatedAt &&
        !existingDraft.sentAt &&
        (lastMs === null || existingDraft.generatedAt.getTime() >= lastMs) &&
        (!surfaceDrafts || existingDraft.dryRun === false)
      ) {
        tally(report, 'already_drafted');
        continue;
      }

      const owned = await claim(chat, now);
      if (!owned) {
        tally(report, 'claim_unavailable');
        continue;
      }

      const generation = await generateFollowUp(
        buildDraftInput({
          chat,
          lead,
          step: verdict.step,
          previousFollowUpText: owned.first?.text || null,
          declineSignal: verdict.declineSignal,
          seenStatus: verdict.seenStatus,
          now,
        })
      );

      if (generation.status === 'error') {
        await FollowUpModel.updateOne(
          { _id: owned._id },
          { $set: { status: 'failed', lastError: generation.reason, lastDecision: { reason: 'generation_error', at: now } } }
        );
        tally(report, 'generation_error');
        continue;
      }

      // Re-read just before storing: a reply that arrived during generation wins.
      const fresh = await ChatLogModel.findById(chat._id)
        .select('platform senderPsid agentEnabled chatOutcome updatedAt messages')
        .lean();
      const recheck = fresh
        ? evaluateEligibility(
            toSnapshot(fresh as unknown as CandidateChat, leadHasCallHistory, seenUpTo),
            toState(owned),
            settings,
            now
          )
        : null;

      if (!recheck || !recheck.eligible) {
        await FollowUpModel.updateOne(
          { _id: owned._id },
          {
            $set: {
              status: recheck?.terminal ? 'cancelled' : 'pending',
              ...(recheck?.terminal ? { stopReason: recheck.reason } : {}),
              lastDecision: { reason: `recheck_${recheck?.reason || 'chat_missing'}`, at: now },
            },
          }
        );
        tally(report, `recheck_${recheck?.reason || 'chat_missing'}`);
        continue;
      }

      // Warnings for the reviewer: what the rules saw in the author's messages plus the AI's own doubt.
      const caution =
        [verdict.declineSignal ? `Author wrote: "${verdict.declineSignal}"` : null, generation.caution || null]
          .filter(Boolean)
          .join(' · ') || undefined;

      await FollowUpModel.updateOne(
        { _id: owned._id },
        {
          $set: {
            status: 'pending',
            [stepKey]: {
              text: generation.message,
              generatedAt: now,
              dryRun: !surfaceDrafts,
              model: generation.model,
              ...(caution ? { caution } : {}),
            },
            lastDecision: { reason: surfaceDrafts ? 'drafted_for_approval' : 'drafted_dry_run', at: now },
          },
          $unset: { lastError: 1 },
        }
      );
      report.generated++;
      tally(report, surfaceDrafts ? 'drafted_for_approval' : 'drafted_dry_run');
    } catch (error: unknown) {
      console.error(
        `❌ [FollowUp] Error processing chat ${chat?._id}:`,
        error instanceof Error ? error.message : error
      );
      tally(report, 'unexpected_error');
    }
  }

  console.log(`📋 [FollowUp] Sweep complete: ${JSON.stringify(report)}`);
  return report;
}
