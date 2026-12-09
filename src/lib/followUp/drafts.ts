/**
 * Human-approved follow-ups (workflow A).
 *
 * Lists AI drafts awaiting review and sends/dismisses/regenerates them. Follow-ups are sent as
 * ordinary messages INSIDE Meta's 24-hour window (counted from the author's last message), so no
 * message tag or special approval is needed; drafts that miss the window are no longer sendable.
 * `sendFollowUpDraft` takes the approver as a parameter so an automatic sender (workflow C)
 * can reuse it later with its own identity and extra safeguards.
 */
import type { Types } from 'mongoose';
import connectDB from '@/lib/mongodb';
import ChatLogModel from '@/models/ChatLog';
import CallLogModel from '@/models/CallLog';
import FollowUpModel, { IFollowUp, IFollowUpStep } from '@/models/FollowUp';
import { getChatAuthorDetails } from '@/lib/authorName';
import { appendChatMessage } from '@/lib/chatLog';
import { sendMessageToMeta } from '@/lib/meta';
import { getFollowUpSettings, ResolvedFollowUpSettings } from '@/lib/followUp/config';
import {
  evaluateEligibility,
  findDeclineSignal,
  FollowUpSettingsValues,
  isVoiceCallLead,
  SeenStatus,
} from '@/lib/followUp/eligibility';
import { generateFollowUp } from '@/lib/followUp/generate';
import { buildDraftInput } from '@/lib/followUp/generation';
import { loadSeenUpTo } from '@/lib/followUp/receipts';
import { CandidateChat, CandidateLead, toSnapshot, toState } from '@/lib/followUp/sweep';
import { getFollowUpWindow } from '@/lib/followUp/window';

const MAX_DRAFTS_LISTED = 100;
const MAX_SEND_CHARS = 1000;
const CLAIM_STALE_MS = 15 * 60 * 1000;
const MAX_REGENERATIONS = 5;

export interface DraftView {
  chatId: string;
  platform: 'messenger' | 'instagram';
  senderPsid: string;
  authorName: string | null;
  step: 1 | 2;
  text: string;
  generatedAt: string | null;
  /** Hidden dry-run drafts are listed for review only and cannot be sent. */
  dryRun: boolean;
  /** Why the reviewer should look twice (author seemed to decline, AI doubted it was welcome). */
  caution: string | null;
  /** Last moment the message can still be sent inside Meta's 24h window (ISO). */
  sendBy: string | null;
  /** Whether the author has opened our last message, as far as we know. */
  seenStatus: SeenStatus;
  /** How many times a fresh draft has been requested. */
  regenerations: number;
  recentMessages: Array<{ role: string; content: string; timestamp: string | null }>;
  /** High confidence if no caution flag or decline signal is attached. */
  isHighConfidence: boolean;
  /** Whether this draft will automatically be sent in the final hour window if unreviewed. */
  willAutoSend: boolean;
  leadId?: string | null;
  leadPhone?: string | null;
}

type StepKey = 'first' | 'second';

function stepKeyFor(step: number): StepKey {
  return step === 1 ? 'first' : 'second';
}

/** Settings used to re-validate an existing draft: channel/allowlist/go-live were checked when it was created. */
function revalidationSettings(settings: ResolvedFollowUpSettings): FollowUpSettingsValues {
  return {
    ...settings,
    channels: { messenger: true, instagram: true },
    allowlistPsids: [],
    goLiveAt: null,
  };
}

async function loadChat(chatId: string | Types.ObjectId): Promise<CandidateChat | null> {
  const chat = await ChatLogModel.findById(chatId)
    .select(
      'platform senderPsid chatType agentEnabled chatStatus chatOutcome chatSummary conversationStage updatedAt messages leadId rawWebhookPayload.analysis rawWebhookPayload.visitor'
    )
    .populate('leadId', 'firstName lastName phoneNumber bookTopic writingStage callStatus elevenlabsConversationId')
    .lean();
  return chat as unknown as CandidateChat | null;
}

function leadOf(chat: CandidateChat): CandidateLead | null {
  return chat.leadId && typeof chat.leadId === 'object' && 'callStatus' in chat.leadId
    ? (chat.leadId as CandidateLead)
    : null;
}

async function chatHasCallHistory(chat: CandidateChat): Promise<boolean> {
  const lead = leadOf(chat);
  if (!lead) return false;
  const hasCallLog = Boolean(await CallLogModel.exists({ leadId: lead._id }));
  return isVoiceCallLead(lead, hasCallLog);
}

type DraftCheck =
  | { valid: true; step: 1 | 2; sendBy: Date | null; seenStatus: SeenStatus }
  | { valid: false; reason: string; terminal: boolean };

function toView(
  chat: CandidateChat,
  step: 1 | 2,
  draft: IFollowUpStep,
  info: { sendBy: Date | null; seenStatus: SeenStatus },
  settings?: ResolvedFollowUpSettings
): DraftView {
  const author = getChatAuthorDetails(chat);
  const realName = author.isRealName && author.source !== 'username' && author.source !== 'fallback';
  const isHighConfidence = !draft.caution;
  const willAutoSend =
    isHighConfidence &&
    draft.dryRun !== true &&
    !draft.sentAt &&
    Boolean(settings?.lastHourAutoSendEnabled ?? true);
  const lead = leadOf(chat);
  const leadPhone = lead?.phoneNumber || null;
  const leadId = lead?._id ? String(lead._id) : null;

  return {
    chatId: String(chat._id),
    leadId,
    leadPhone,
    platform: chat.platform,
    senderPsid: chat.senderPsid,
    authorName: realName ? author.displayName : null,
    step,
    text: draft.text || '',
    generatedAt: draft.generatedAt ? new Date(draft.generatedAt).toISOString() : null,
    dryRun: draft.dryRun === true,
    caution: draft.caution || null,
    sendBy: info.sendBy ? info.sendBy.toISOString() : null,
    seenStatus: info.seenStatus,
    regenerations: draft.regenerations || 0,
    recentMessages: (chat.messages || []).slice(-8).map((m) => ({
      role: m.role,
      content: (m.content || '').slice(0, 600),
      timestamp: m.timestamp ? new Date(m.timestamp).toISOString() : null,
    })),
    isHighConfidence,
    willAutoSend,
  };
}

/** Is this record's pending draft still sendable right now? Returns the draft step or a reason it isn't. */
async function checkDraftValid(
  chat: CandidateChat,
  record: IFollowUp,
  settings: ResolvedFollowUpSettings,
  now: Date
): Promise<DraftCheck> {
  const seenMap = await loadSeenUpTo([chat]);
  const seenUpTo = seenMap.get(`${chat.platform}:${chat.senderPsid}`) ?? null;
  const verdict = evaluateEligibility(
    toSnapshot(chat, await chatHasCallHistory(chat), seenUpTo),
    toState(record),
    revalidationSettings(settings),
    now
  );
  // A draft was due when it was written. If the author opens our message afterwards, the rules push the
  // due time back ("not_due"), but the draft must stay sendable until the messaging window closes.
  if ((verdict.eligible || verdict.reason === 'not_due') && verdict.step) {
    return { valid: true, step: verdict.step, sendBy: verdict.sendBy ?? null, seenStatus: verdict.seenStatus ?? 'unknown' };
  }
  return { valid: false, reason: verdict.reason, terminal: verdict.terminal };
}

export async function listFollowUpDrafts(): Promise<{ actionable: DraftView[]; dryRun: DraftView[] }> {
  await connectDB();
  const now = new Date();
  const settings = await getFollowUpSettings();

  const records = await FollowUpModel.find({
    status: 'pending',
    $or: [
      { step: 0, 'first.text': { $exists: true } },
      { step: 1, 'second.text': { $exists: true } },
    ],
  })
    .sort({ updatedAt: -1 })
    .limit(MAX_DRAFTS_LISTED);

  const actionable: DraftView[] = [];
  const dryRun: DraftView[] = [];

  for (const record of records) {
    const step = (record.step + 1) as 1 | 2;
    const draft = record[stepKeyFor(step)];
    if (!draft?.text || draft.sentAt) continue;

    const chat = await loadChat(record.chatLogId);
    if (!chat) continue;

    const check = await checkDraftValid(chat, record, settings, now);
    if (!check.valid || check.step !== step) continue; // stale: user replied, human took over, etc.

    (draft.dryRun ? dryRun : actionable).push(toView(chat, step, draft, check, settings));
  }

  // Most urgent first (closest to the end of the messaging window); drafts needing a second look break ties.
  const byUrgency = (a: DraftView, b: DraftView) =>
    (a.sendBy || '9999').localeCompare(b.sendBy || '9999') || Number(Boolean(a.caution)) - Number(Boolean(b.caution));
  actionable.sort(byUrgency);
  dryRun.sort(byUrgency);

  return { actionable, dryRun };
}

export interface DraftCounts {
  /** Drafts waiting for approval right now (stale ones, e.g. the author replied, are excluded). */
  count: number;
  /** How many of those carry a caution and need a careful look. */
  flagged: number;
}

const COUNT_CACHE_MS = 30_000;
let countCache: { at: number; value: DraftCounts } | null = null;

/**
 * Cheap count for the sidebar badge. Uses the same validation as the review page, so the badge
 * always matches the list, and is cached briefly so many open tabs polling don't each hit the database.
 */
export async function getFollowUpDraftCounts(): Promise<DraftCounts> {
  if (countCache && Date.now() - countCache.at < COUNT_CACHE_MS) return countCache.value;
  const { actionable } = await listFollowUpDrafts();
  const value = { count: actionable.length, flagged: actionable.filter((d) => d.caution).length };
  countCache = { at: Date.now(), value };
  return value;
}

/** Call after a draft is sent or dismissed so the badge updates immediately. */
export function invalidateDraftCountCache() {
  countCache = null;
}

export interface BlockedChatView {
  chatId: string;
  platform: 'messenger' | 'instagram';
  senderPsid: string;
  blockedAt: string;
}

/** Chats left without a draft because the author explicitly asked to stop being contacted. */
export async function listStopRequestedChats(): Promise<BlockedChatView[]> {
  await connectDB();
  const records = await FollowUpModel.find({ stopReason: 'stop_requested' })
    .sort({ updatedAt: -1 })
    .limit(50)
    .lean();
  return records.map((r) => ({
    chatId: String(r.chatLogId),
    platform: r.platform,
    senderPsid: r.senderPsid,
    blockedAt: new Date(r.updatedAt).toISOString(),
  }));
}

/** The sendable draft for one chat, if any (used by the card on /chats/[id]). */
export async function getActionableDraftForChat(chatId: string): Promise<DraftView | null> {
  await connectDB();
  const record = await FollowUpModel.findOne({ chatLogId: chatId, status: 'pending' });
  if (!record) return null;

  const step = (record.step + 1) as 1 | 2;
  if (step > 2) return null;
  const draft = record[stepKeyFor(step)];
  if (!draft?.text || draft.sentAt || draft.dryRun) return null;

  const chat = await loadChat(chatId);
  if (!chat) return null;

  const settings = await getFollowUpSettings();
  const check = await checkDraftValid(chat, record, settings, new Date());
  if (!check.valid || check.step !== step) return null;
  return toView(chat, step, draft, check, settings);
}

export type DraftActionResult = { success: true } | { success: false; error: string };

function describeMetaError(error: unknown): string {
  if (!error) return 'Unknown error from Meta';
  if (typeof error === 'string') return error;
  const e = error as { error?: { message?: string; code?: number }; message?: string };
  const message = e.error?.message || e.message;
  if (message && /HUMAN_TAG|human.?agent/i.test(message)) {
    return 'The 24-hour messaging window for this author has closed, and Meta only allows later messages through its Human Agent feature, which is not approved for this app.';
  }
  return message ? `${message}${e.error?.code ? ` (code ${e.error.code})` : ''}` : JSON.stringify(error).slice(0, 300);
}

/**
 * Send an approved draft. The caller must already have authenticated the admin.
 * `text` is the (possibly edited) final wording; the AI's original is kept for audit.
 */
export async function sendFollowUpDraft(params: {
  chatId: string;
  text: string;
  sentBy: string;
}): Promise<DraftActionResult> {
  const text = (params.text || '').trim();
  if (!text) return { success: false, error: 'Message cannot be empty.' };
  if (text.length > MAX_SEND_CHARS) {
    return { success: false, error: `Message is too long (max ${MAX_SEND_CHARS} characters).` };
  }

  await connectDB();
  const now = new Date();
  const record = await FollowUpModel.findOne({ chatLogId: params.chatId });
  if (!record || record.status !== 'pending') {
    return { success: false, error: 'There is no pending follow-up for this chat.' };
  }

  const step = (record.step + 1) as 1 | 2;
  if (step > 2) return { success: false, error: 'This follow-up cycle is already complete.' };
  const stepKey = stepKeyFor(step);
  const draft = record[stepKey];
  if (!draft?.text || draft.sentAt) return { success: false, error: 'No unsent draft found.' };
  if (draft.dryRun) {
    return { success: false, error: 'This is a hidden dry-run draft. Switch the mode to "draft" first.' };
  }

  const chat = await loadChat(params.chatId);
  if (!chat) return { success: false, error: 'Chat not found.' };

  const settings = await getFollowUpSettings();
  const check = await checkDraftValid(chat, record, settings, now);
  if (!check.valid || check.step !== step) {
    const reason = check.valid ? 'step_changed' : check.reason;
    if (!check.valid && check.terminal) {
      await FollowUpModel.updateOne(
        { _id: record._id, status: 'pending' },
        { $set: { status: 'cancelled', stopReason: reason, lastDecision: { reason: `send_blocked_${reason}`, at: now } } }
      );
    }
    return { success: false, error: `This draft can no longer be sent (${reason.replace(/_/g, ' ')}).` };
  }

  // Take the send lock; a double click or a second admin gets "already being sent".
  const claimed = await FollowUpModel.findOneAndUpdate(
    {
      _id: record._id,
      step: record.step,
      [`${stepKey}.sentAt`]: { $exists: false },
      $or: [{ status: 'pending' }, { status: 'claimed', claimedAt: { $lt: new Date(now.getTime() - CLAIM_STALE_MS) } }],
    },
    { $set: { status: 'claimed', claimedAt: now } },
    { new: true }
  );
  if (!claimed) return { success: false, error: 'This follow-up is already being sent.' };

  // An ordinary message: the draft is only sendable while the author's 24h messaging window is open
  // (checked above), so no message tag is used.
  const sent = await sendMessageToMeta(chat.senderPsid, text, undefined, undefined, chat.platform);
  if (!sent.success) {
    const error = describeMetaError(sent.error);
    await FollowUpModel.updateOne(
      { _id: record._id },
      { $set: { status: 'pending', lastError: error, lastDecision: { reason: 'send_failed', at: now } } }
    );
    return { success: false, error: `Meta rejected the message: ${error}` };
  }

  const metaMessageId = (sent.data as { message_id?: string } | undefined)?.message_id;
  const edited = text !== draft.text;

  // The message is already delivered; record everything even if one write fails.
  try {
    await appendChatMessage({
      chatId: params.chatId,
      senderPsid: chat.senderPsid,
      platform: chat.platform,
      role: 'agent', // sent as Emma so the agent sees it as its own message when the user replies
      content: text,
    });
  } catch (error) {
    console.error('❌ [FollowUp] Sent but failed to append to ChatLog:', error);
  }

  await FollowUpModel.updateOne(
    { _id: record._id },
    {
      $set: {
        step,
        status: step >= Math.min(2, Math.max(1, settings.maxFollowUps)) ? 'completed' : 'pending',
        [stepKey]: {
          text,
          generatedAt: draft.generatedAt,
          model: draft.model,
          dryRun: false,
          sentAt: now,
          sentBy: params.sentBy,
          metaMessageId,
          ...(edited ? { originalText: draft.text } : {}),
          ...(draft.caution ? { caution: draft.caution } : {}),
        },
        lastDecision: {
          reason: params.sentBy.includes('Fail-safe') ? 'sent_last_hour_failsafe' : 'sent_by_admin',
          at: now,
        },
      },
      $unset: { lastError: 1 },
    }
  );

  console.log(`📤 [FollowUp] Follow-up ${step} sent to ${chat.senderPsid} (${chat.platform}) by ${params.sentBy}${edited ? ' (edited)' : ''}`);
  invalidateDraftCountCache();
  return { success: true };
}

/** Dismiss the draft and end this chat's follow-up cycle. The caller must already have authenticated the admin. */
export async function dismissFollowUpDraft(params: {
  chatId: string;
  dismissedBy: string;
}): Promise<DraftActionResult> {
  await connectDB();
  const updated = await FollowUpModel.findOneAndUpdate(
    { chatLogId: params.chatId, status: 'pending' },
    {
      $set: {
        status: 'cancelled',
        stopReason: `dismissed_by_admin: ${params.dismissedBy}`,
        lastDecision: { reason: 'dismissed_by_admin', at: new Date() },
      },
    }
  );
  invalidateDraftCountCache();
  return updated ? { success: true } : { success: false, error: 'There is no pending follow-up for this chat.' };
}

export type RegenerateResult = { success: true } | { success: false; error: string };

/**
 * Replace the current unsent draft with a freshly written one (e.g. the reviewer did not like the wording).
 * The caller must already have authenticated the admin. Limited to a few tries per draft.
 */
export async function regenerateFollowUpDraft(params: { chatId: string; requestedBy: string }): Promise<RegenerateResult> {
  await connectDB();
  const now = new Date();
  const record = await FollowUpModel.findOne({ chatLogId: params.chatId });
  if (!record || record.status !== 'pending') {
    return { success: false, error: 'There is no pending follow-up for this chat.' };
  }

  const step = (record.step + 1) as 1 | 2;
  if (step > 2) return { success: false, error: 'This follow-up cycle is already complete.' };
  const stepKey = stepKeyFor(step);
  const draft = record[stepKey];
  if (!draft?.text || draft.sentAt) return { success: false, error: 'No unsent draft found.' };
  if (draft.dryRun) return { success: false, error: 'This is a hidden dry-run draft.' };
  if ((draft.regenerations || 0) >= MAX_REGENERATIONS) {
    return { success: false, error: `Regeneration limit reached (${MAX_REGENERATIONS}). Edit the text by hand or dismiss the draft.` };
  }

  const chat = await loadChat(params.chatId);
  if (!chat) return { success: false, error: 'Chat not found.' };

  const check = await checkDraftValid(chat, record, await getFollowUpSettings(), now);
  if (!check.valid || check.step !== step) {
    const reason = check.valid ? 'step_changed' : check.reason;
    return { success: false, error: `This draft can no longer be changed (${reason.replace(/_/g, ' ')}).` };
  }

  const declineSignal = findDeclineSignal(chat.messages || []);
  const generation = await generateFollowUp(
    buildDraftInput({
      chat,
      lead: leadOf(chat),
      step,
      previousFollowUpText: record.first?.text || null,
      declineSignal,
      seenStatus: check.seenStatus,
      now,
    })
  );
  if (generation.status === 'error') {
    return { success: false, error: `Could not write a new draft right now (${generation.reason}). Please try again.` };
  }

  const caution =
    [declineSignal ? `Author wrote: "${declineSignal}"` : null, generation.caution || null].filter(Boolean).join(' · ') ||
    undefined;

  // Only replace the draft if nobody sent or cancelled it while the model was writing.
  const updated = await FollowUpModel.findOneAndUpdate(
    { _id: record._id, status: 'pending', [`${stepKey}.sentAt`]: { $exists: false } },
    {
      $set: {
        [`${stepKey}.text`]: generation.message,
        [`${stepKey}.generatedAt`]: now,
        [`${stepKey}.model`]: generation.model,
        [`${stepKey}.dryRun`]: false,
        [`${stepKey}.regenerations`]: (draft.regenerations || 0) + 1,
        ...(caution ? { [`${stepKey}.caution`]: caution } : {}),
        lastDecision: { reason: `regenerated_by_${params.requestedBy}`.slice(0, 120), at: now },
      },
      ...(caution ? {} : { $unset: { [`${stepKey}.caution`]: 1 } }),
    }
  );
  if (!updated) return { success: false, error: 'The draft was changed or sent in the meantime.' };

  invalidateDraftCountCache();
  return { success: true };
}

// ---------------------------------------------------------------------------
// On-demand drafts (the "Generate follow-up" button on a chat)
// ---------------------------------------------------------------------------

/** Plain-language reasons a follow-up cannot be generated for a chat. */
const MANUAL_BLOCK_MESSAGE: Partial<Record<string, string>> = {
  unsupported_platform: 'Follow-ups are only available for Messenger and Instagram chats.',
  invalid_psid: 'This chat has no real Messenger/Instagram contact to message.',
  stop_requested: 'The author asked us to stop contacting them.',
  opted_out: 'The author asked us to stop contacting them.',
  human_takeover: 'A team member has taken over this chat (Emma is switched off).',
  no_user_message: 'The author never wrote anything, so there is nothing to follow up on.',
  last_message_not_agent: 'The conversation is not waiting on the author. Their message is the latest one.',
  recent_admin_reply: 'A team member replied recently.',
  user_replied: 'The author has replied since the last follow-up.',
  outside_messaging_window:
    "More than 24 hours have passed since the author's last message, so Meta no longer allows us to message them.",
  cycle_complete: 'A follow-up has already been sent for this chat.',
};

function blockMessage(reason: string): string {
  return MANUAL_BLOCK_MESSAGE[reason] || `A follow-up is not possible (${reason.replace(/_/g, ' ')}).`;
}

export interface ManualFollowUpStatus {
  /** The generate button should be offered. */
  canGenerate: boolean;
  /** Why not, when canGenerate is false. */
  blockedReason: string | null;
  /** Last moment a message can still be sent (ISO), when known. */
  sendBy: string | null;
  seenStatus: SeenStatus;
}

/**
 * Everything checked before a manual draft is written. The timing waits (4h / 23h) are skipped on
 * purpose, because a person asked for it; the safety rules still apply.
 */
async function evaluateForManual(chat: CandidateChat, settings: ResolvedFollowUpSettings, now: Date) {
  const seenUpTo = (await loadSeenUpTo([chat])).get(`${chat.platform}:${chat.senderPsid}`) ?? null;
  const verdict = evaluateEligibility(
    toSnapshot(chat, false, seenUpTo),
    { step: 0 },
    // A reviewer chose this chat, so channel switches, allowlist, go-live date and the voice-call exclusion do not apply.
    { ...revalidationSettings(settings), excludeVoiceCallLeads: false },
    now
  );
  return { verdict, ok: verdict.eligible || verdict.reason === 'not_due' };
}

/** Can a follow-up be generated for this chat right now, and if not, why not? */
export async function getManualFollowUpStatus(chatId: string): Promise<ManualFollowUpStatus> {
  await connectDB();
  const blocked = (blockedReason: string): ManualFollowUpStatus => ({
    canGenerate: false,
    blockedReason,
    sendBy: null,
    seenStatus: 'unknown',
  });

  const chat = await loadChat(chatId);
  if (!chat) return blocked('Chat not found.');

  const record = await FollowUpModel.findOne({ chatLogId: chatId }).lean();
  if (record?.optedOut) return blocked(blockMessage('opted_out'));
  if (record?.first?.sentAt || record?.status === 'completed') return blocked(blockMessage('cycle_complete'));

  const { verdict, ok } = await evaluateForManual(chat, await getFollowUpSettings(), new Date());
  if (!ok) return blocked(blockMessage(verdict.reason));
  return {
    canGenerate: true,
    blockedReason: null,
    sendBy: verdict.sendBy ? verdict.sendBy.toISOString() : null,
    seenStatus: verdict.seenStatus ?? 'unknown',
  };
}

/**
 * Write a follow-up draft for one chat on request. It only GENERATES: the draft then shows up on the chat
 * page and on /follow-ups like any other, and a person still has to review and send it. The timing waits
 * are skipped, but every safety rule (stop request, human takeover, closed 24h window, ...) still applies.
 * The caller must already have authenticated the admin.
 */
export async function generateManualFollowUpDraft(params: {
  chatId: string;
  requestedBy: string;
}): Promise<DraftActionResult> {
  await connectDB();
  const now = new Date();

  const chat = await loadChat(params.chatId);
  if (!chat) return { success: false, error: 'Chat not found.' };

  const settings = await getFollowUpSettings();
  const { verdict, ok } = await evaluateForManual(chat, settings, now);
  if (!ok) return { success: false, error: blockMessage(verdict.reason) };

  const existing = await FollowUpModel.findOne({ chatLogId: params.chatId });
  if (existing) {
    if (existing.optedOut) return { success: false, error: blockMessage('opted_out') };
    if (existing.first?.sentAt || existing.status === 'completed') return { success: false, error: blockMessage('cycle_complete') };
    if (existing.status === 'claimed' && existing.claimedAt && now.getTime() - existing.claimedAt.getTime() < CLAIM_STALE_MS) {
      return { success: false, error: 'A draft is being written for this chat right now. Try again in a moment.' };
    }
    if (existing.status === 'pending' && existing.first?.text && !existing.first.dryRun && !existing.first.sentAt) {
      return { success: false, error: 'This chat already has a draft waiting for review.' };
    }
  }

  // Take the record (creating it if needed). Cancelled / failed / hidden dry-run records are reopened.
  let owned: IFollowUp | null;
  try {
    owned = await FollowUpModel.findOneAndUpdate(
      {
        chatLogId: params.chatId,
        $or: [
          { status: { $in: ['pending', 'failed', 'cancelled'] } },
          { status: 'claimed', claimedAt: { $lt: new Date(now.getTime() - CLAIM_STALE_MS) } },
        ],
        optedOut: { $ne: true },
        'first.sentAt': { $exists: false },
      },
      {
        $set: { status: 'claimed', claimedAt: now, step: 0 },
        $inc: { attempts: 1 },
        $unset: { stopReason: 1, lastError: 1 },
        $setOnInsert: { senderPsid: chat.senderPsid, platform: chat.platform, optedOut: false, cycleStartedAt: now },
      },
      { upsert: true, new: true }
    );
  } catch (error) {
    if ((error as { code?: number } | null)?.code === 11000) {
      return { success: false, error: 'This chat is being handled right now. Try again in a moment.' };
    }
    throw error;
  }
  if (!owned) return { success: false, error: 'Could not start a draft for this chat.' };

  const declineSignal = verdict.declineSignal ?? findDeclineSignal(chat.messages || []);
  const generation = await generateFollowUp(
    buildDraftInput({
      chat,
      lead: leadOf(chat),
      step: 1,
      previousFollowUpText: null,
      declineSignal,
      seenStatus: verdict.seenStatus ?? 'unknown',
      now,
    })
  );

  if (generation.status === 'error') {
    await FollowUpModel.updateOne(
      { _id: owned._id },
      { $set: { status: 'failed', lastError: generation.reason, lastDecision: { reason: 'manual_generation_error', at: now } } }
    );
    return { success: false, error: `Could not write a draft right now (${generation.reason}). Please try again.` };
  }

  const caution =
    [declineSignal ? `Author wrote: "${declineSignal}"` : null, generation.caution || null].filter(Boolean).join(' · ') ||
    undefined;

  await FollowUpModel.updateOne(
    { _id: owned._id },
    {
      $set: {
        status: 'pending',
        step: 0,
        first: {
          text: generation.message,
          generatedAt: now,
          dryRun: false, // asked for by a person, so it is shown for review whatever the global mode is
          model: generation.model,
          ...(caution ? { caution } : {}),
        },
        lastDecision: { reason: `manual_draft_by_${params.requestedBy}`.slice(0, 120), at: now },
      },
    }
  );

  invalidateDraftCountCache();
  return { success: true };
}

/**
 * Automatically send a pending follow-up in the last hour before Meta's 24h window closes,
 * IF AND ONLY IF:
 * 1. The bot is confident (no caution flag, no decline signal).
 * 2. Human consultant has not sent/approved it yet.
 * 3. Last-hour fail-safe setting is enabled.
 * 4. We strictly follow up once only (step: 0 -> 1, then completed).
 */
export async function autoSendLastHourDraft(params: {
  chatId: string;
}): Promise<{ success: boolean; error?: string; skipped?: boolean; reason?: string }> {
  await connectDB();
  const now = new Date();
  const settings = await getFollowUpSettings();

  if (settings.lastHourAutoSendEnabled === false) {
    return { success: false, skipped: true, reason: 'last_hour_auto_send_disabled' };
  }
  if (settings.circuitOpen) {
    return { success: false, skipped: true, reason: 'circuit_open' };
  }
  if (settings.mode !== 'draft') {
    return { success: false, skipped: true, reason: 'not_in_draft_mode' };
  }

  const record = await FollowUpModel.findOne({ chatLogId: params.chatId, status: 'pending' });
  if (!record) {
    return { success: false, error: 'No pending follow-up record found.' };
  }

  // Strictly follow up once only
  if (record.step !== 0) {
    return { success: false, skipped: true, reason: 'already_followed_up_once' };
  }

  const draft = record.first;
  if (!draft?.text || draft.sentAt) {
    return { success: false, error: 'No unsent first draft found.' };
  }
  if (draft.dryRun) {
    return { success: false, skipped: true, reason: 'dry_run_draft' };
  }

  // Confidence Gate: if caution is present, bot is NOT confident -> keep manual only
  if (draft.caution) {
    return {
      success: false,
      skipped: true,
      reason: `caution_flag_present: ${draft.caution}`,
    };
  }

  const chat = await loadChat(params.chatId);
  if (!chat) return { success: false, error: 'Chat not found.' };

  // Check window: verify we are indeed in the final hour window
  const windowInfo = getFollowUpWindow(chat.platform, chat.messages, now);
  if (windowInfo.state === 'expired' || windowInfo.msLeft === null || windowInfo.msLeft <= 0) {
    return { success: false, error: '24h window already expired.' };
  }

  const windowLimitMs = (settings.lastHourWindowMinutes || 60) * 60 * 1000;
  if (windowInfo.msLeft > windowLimitMs) {
    return { success: false, skipped: true, reason: 'not_in_last_hour_window_yet' };
  }

  // Re-verify eligibility (checks for customer reply, human admin message, voice call lead, opt-out/stop)
  const check = await checkDraftValid(chat, record, settings, now);
  if (!check.valid || check.step !== 1) {
    const reason = check.valid ? 'step_changed' : check.reason;
    if (!check.valid && check.terminal) {
      await FollowUpModel.updateOne(
        { _id: record._id, status: 'pending' },
        { $set: { status: 'cancelled', stopReason: reason, lastDecision: { reason: `auto_send_blocked_${reason}`, at: now } } }
      );
    }
    return { success: false, skipped: true, reason: `draft_invalid: ${reason}` };
  }

  // Send the follow-up draft using the verified text
  const sendResult = await sendFollowUpDraft({
    chatId: params.chatId,
    text: draft.text,
    sentBy: 'Emma AI (Last-Hour Fail-safe)',
  });

  if (sendResult.success) {
    console.log(
      `🤖 [FollowUp] Last-hour fail-safe successfully sent follow-up to ${chat.senderPsid} (${chat.platform})`
    );
  }

  return sendResult;
}
