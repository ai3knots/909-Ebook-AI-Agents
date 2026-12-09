import type { Document } from 'mongoose';
import connectDB from '@/lib/mongodb';
import FollowUpSettingsModel, { IFollowUpSettings } from '@/models/FollowUpSettings';
import {
  DEFAULT_FOLLOWUP_SETTINGS,
  FollowUpMode,
  FollowUpSettingsValues,
} from '@/lib/followUp/eligibility';

const SETTINGS_KEY = 'followup_settings';
/** Consecutive failed sends after which the circuit breaker opens. */
export const CIRCUIT_BREAKER_THRESHOLD = 3;

export interface ResolvedFollowUpSettings extends FollowUpSettingsValues {
  circuitOpen: boolean;
  circuitReason?: string;
  consecutiveFailures: number;
}

function envBool(name: string): boolean | undefined {
  const raw = process.env[name];
  if (raw === undefined || raw === '') return undefined;
  return ['1', 'true', 'yes', 'on'].includes(raw.trim().toLowerCase());
}

function envDate(name: string): Date | null | undefined {
  const raw = process.env[name];
  if (!raw) return undefined;
  const d = new Date(raw);
  return Number.isNaN(d.getTime()) ? undefined : d;
}

function envList(name: string): string[] | undefined {
  const raw = process.env[name];
  if (!raw) return undefined;
  return raw.split(',').map((s) => s.trim()).filter(Boolean);
}

function envMode(): FollowUpMode | undefined {
  const raw = process.env.FOLLOWUP_MODE?.trim();
  return raw === 'auto' || raw === 'draft' || raw === 'dry_run' ? raw : undefined;
}

/** Defaults, then env variables, then the database document (highest priority). */
export function resolveSettings(doc?: Partial<IFollowUpSettings> | null): ResolvedFollowUpSettings {
  const d = DEFAULT_FOLLOWUP_SETTINGS;

  return {
    mode: doc?.mode ?? envMode() ?? d.mode,
    channels: {
      messenger: doc?.messengerEnabled ?? envBool('FOLLOWUP_MESSENGER_ENABLED') ?? d.channels.messenger,
      instagram: doc?.instagramEnabled ?? envBool('FOLLOWUP_INSTAGRAM_ENABLED') ?? d.channels.instagram,
    },
    unseenAfterHours: doc?.unseenAfterHours ?? d.unseenAfterHours,
    seenAfterHours: (doc?.seenAfterHours === 23 || doc?.seenAfterHours === undefined) ? d.seenAfterHours : doc.seenAfterHours,
    messagingWindowHours: doc?.messagingWindowHours ?? d.messagingWindowHours,
    windowMarginMinutes: doc?.windowMarginMinutes ?? d.windowMarginMinutes,
    reviewBufferMinutes: doc?.reviewBufferMinutes ?? d.reviewBufferMinutes,
    maxFollowUps: doc?.maxFollowUps ?? d.maxFollowUps,
    readReceiptsSince: doc?.readReceiptsSince ?? envDate('FOLLOWUP_READ_RECEIPTS_SINCE') ?? d.readReceiptsSince,
    sendWindowStartHour: doc?.sendWindowStartHour ?? d.sendWindowStartHour,
    sendWindowEndHour: doc?.sendWindowEndHour ?? d.sendWindowEndHour,
    timeZone: doc?.timeZone ?? d.timeZone,
    maxSendsPerRun: doc?.maxSendsPerRun ?? d.maxSendsPerRun,
    maxSendsPerDay: doc?.maxSendsPerDay ?? d.maxSendsPerDay,
    excludeVoiceCallLeads: doc?.excludeVoiceCallLeads ?? d.excludeVoiceCallLeads,
    allowlistPsids: doc?.allowlistPsids ?? envList('FOLLOWUP_ALLOWLIST') ?? d.allowlistPsids,
    goLiveAt: doc?.goLiveAt ?? envDate('FOLLOWUP_GO_LIVE_AT') ?? d.goLiveAt,
    recentAdminReplyHours: doc?.recentAdminReplyHours ?? d.recentAdminReplyHours,
    lastHourAutoSendEnabled: doc?.lastHourAutoSendEnabled ?? envBool('FOLLOWUP_LAST_HOUR_AUTO_SEND_ENABLED') ?? d.lastHourAutoSendEnabled,
    lastHourWindowMinutes: doc?.lastHourWindowMinutes ?? d.lastHourWindowMinutes,
    circuitOpen: doc?.circuitOpen === true,
    circuitReason: doc?.circuitReason,
    consecutiveFailures: doc?.consecutiveFailures ?? 0,
  };
}

export async function getFollowUpSettings(): Promise<ResolvedFollowUpSettings> {
  await connectDB();
  const doc = await FollowUpSettingsModel.findOne({ key: SETTINGS_KEY }).lean();
  return resolveSettings(doc);
}

export type FollowUpSettingsPatch = Partial<
  Omit<IFollowUpSettings, keyof Document | 'key' | 'createdAt' | 'updatedAt' | 'readReceiptsSince'>
> & {
  /** A date turns seen-tracking on from that moment; null turns it off. */
  readReceiptsSince?: Date | null;
};

/** Persist runtime overrides. Server-side helper only; deliberately not a server action. */
export async function updateFollowUpSettings(patch: FollowUpSettingsPatch): Promise<ResolvedFollowUpSettings> {
  await connectDB();
  const { readReceiptsSince, ...rest } = patch;
  const update: { $set: Record<string, unknown>; $unset?: Record<string, 1> } = {
    $set: { ...rest, key: SETTINGS_KEY },
  };
  if (readReceiptsSince instanceof Date) update.$set.readReceiptsSince = readReceiptsSince;
  else if (readReceiptsSince === null) update.$unset = { readReceiptsSince: 1 };

  const doc = await FollowUpSettingsModel.findOneAndUpdate({ key: SETTINGS_KEY }, update, {
    upsert: true,
    new: true,
  }).lean();
  return resolveSettings(doc);
}

/** Stop all sending until someone re-enables it. */
export async function openCircuitBreaker(reason: string): Promise<void> {
  await connectDB();
  await FollowUpSettingsModel.findOneAndUpdate(
    { key: SETTINGS_KEY },
    { $set: { key: SETTINGS_KEY, circuitOpen: true, circuitReason: reason, circuitOpenedAt: new Date() } },
    { upsert: true }
  );
  console.error(`🛑 [FollowUp] Circuit breaker OPEN: ${reason}`);
}

export async function resetCircuitBreaker(): Promise<void> {
  await connectDB();
  await FollowUpSettingsModel.findOneAndUpdate(
    { key: SETTINGS_KEY },
    { $set: { key: SETTINGS_KEY, circuitOpen: false, consecutiveFailures: 0 }, $unset: { circuitReason: 1 } },
    { upsert: true }
  );
}

/**
 * Record the outcome of a real send. A success clears the failure streak; failures
 * accumulate and open the breaker at the threshold. A policy-style rejection
 * (`immediateTrip`) opens it straight away.
 */
export async function recordSendOutcome(
  outcome: { success: true } | { success: false; reason: string; immediateTrip?: boolean }
): Promise<void> {
  await connectDB();

  if (outcome.success) {
    await FollowUpSettingsModel.findOneAndUpdate(
      { key: SETTINGS_KEY },
      { $set: { key: SETTINGS_KEY, consecutiveFailures: 0 } },
      { upsert: true }
    );
    return;
  }

  const updated = await FollowUpSettingsModel.findOneAndUpdate(
    { key: SETTINGS_KEY },
    { $set: { key: SETTINGS_KEY }, $inc: { consecutiveFailures: 1 } },
    { upsert: true, new: true }
  ).lean();

  if (outcome.immediateTrip || (updated?.consecutiveFailures ?? 0) >= CIRCUIT_BREAKER_THRESHOLD) {
    await openCircuitBreaker(outcome.reason);
  }
}
