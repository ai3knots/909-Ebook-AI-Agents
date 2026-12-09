import connectDB from '@/lib/mongodb';
import ChatLogModel from '@/models/ChatLog';

export type EngagementOutcome =
  | 'bounced_instant'
  | 'bounced_reader'
  | 'opened_widget'
  | 'chatted';

export interface VisitorTimelineEvent {
  event: string;
  timestamp: string;
  staySeconds?: number;
  pageUrl?: string;
  exitReason?: string;
  tabId?: string;
  ip?: string;
}

export interface BufferedStayEntry {
  sessionId: string;
  stayDurationSeconds: number;
  lastSeenAt: Date;
  isOnline: boolean;
  activeTabIds: string[];
  hasInteracted: boolean;
  manualWidgetOpened: boolean;
  hasChatted: boolean;
  exitReason: string;
  engagementOutcome: EngagementOutcome;
  pendingTimelineEvents: VisitorTimelineEvent[];
}

export function computeEngagementOutcome(input: {
  stayDurationSeconds: number;
  hasInteracted?: boolean;
  manualWidgetOpened?: boolean;
  hasChatted?: boolean;
}): EngagementOutcome {
  if (input.hasChatted) return 'chatted';
  if (input.manualWidgetOpened) return 'opened_widget';
  if ((input.stayDurationSeconds || 1) < 10 && !input.hasInteracted) {
    return 'bounced_instant';
  }
  return 'bounced_reader';
}

const FLUSH_INTERVAL_MS = 15000; // 15 seconds coalesced bulkWrite
const MAX_RECENT_STATE_SIZE = 2000;

interface StayBufferState {
  pendingWrites: Map<string, BufferedStayEntry>;
  recentOverlay: Map<string, BufferedStayEntry>;
  flushTimer: ReturnType<typeof setTimeout> | null;
  isFlushing: boolean;
}

declare global {
  // eslint-disable-next-line no-var
  var __mphStayBufferState: StayBufferState | undefined;
}

const bufferState: StayBufferState =
  globalThis.__mphStayBufferState ||
  (globalThis.__mphStayBufferState = {
    pendingWrites: new Map<string, BufferedStayEntry>(),
    recentOverlay: new Map<string, BufferedStayEntry>(),
    flushTimer: null,
    isFlushing: false,
  });

async function flushPendingStayUpdates() {
  bufferState.flushTimer = null;
  if (bufferState.isFlushing || bufferState.pendingWrites.size === 0) {
    return;
  }

  bufferState.isFlushing = true;
  const batchEntries = Array.from(bufferState.pendingWrites.values());
  bufferState.pendingWrites.clear();

  try {
    await connectDB();
    const bulkOps = batchEntries.map((entry) => {
      const updateOp: Record<string, any> = {
        $max: {
          stayDurationSeconds: entry.stayDurationSeconds,
          'rawWebhookPayload.visitor.stayDurationSeconds':
            entry.stayDurationSeconds,
        },
        $set: {
          lastSeenAt: entry.lastSeenAt,
          'rawWebhookPayload.visitor.lastSeenAt':
            entry.lastSeenAt.toISOString(),
          'rawWebhookPayload.visitor.isOnline': entry.isOnline,
          'rawWebhookPayload.visitor.activeTabCount': entry.activeTabIds.length,
          'rawWebhookPayload.visitor.hasInteracted': entry.hasInteracted,
          'rawWebhookPayload.visitor.exitReason': entry.exitReason,
          'rawWebhookPayload.visitor.engagementOutcome': entry.engagementOutcome,
        },
      };
      if (entry.pendingTimelineEvents.length > 0) {
        updateOp.$push = {
          'rawWebhookPayload.visitor.visitorTimeline': {
            $each: entry.pendingTimelineEvents,
            $slice: -50,
          },
        };
      }
      return {
        updateOne: {
          filter: { senderPsid: entry.sessionId },
          update: updateOp,
        },
      };
    });

    if (bulkOps.length > 0) {
      await ChatLogModel.bulkWrite(bulkOps, { ordered: false });
      for (const entry of batchEntries) {
        const recent = bufferState.recentOverlay.get(entry.sessionId);
        if (recent) {
          recent.pendingTimelineEvents = [];
        }
      }
    }
  } catch (err) {
    console.warn('[StayTimeBuffer] Non-fatal bulkWrite flush warning:', err);
  } finally {
    bufferState.isFlushing = false;
    // If new updates arrived while flushing, schedule the next 15s batch
    if (bufferState.pendingWrites.size > 0 && !bufferState.flushTimer) {
      bufferState.flushTimer = setTimeout(
        flushPendingStayUpdates,
        FLUSH_INTERVAL_MS
      );
    }
  }
}

/**
 * Enqueues a visitor stay-time update in server RAM (0.01ms, zero immediate DB write).
 * Multiple updates for the same visitor within 15s are merged into a single operation
 * and flushed to MongoDB via one batched bulkWrite().
 */
export function enqueueStayTimeUpdate(input: {
  sessionId: string;
  stayDurationSeconds: number;
  isOnline: boolean;
  tabId?: string;
  event?: string;
  exitReason?: string;
  hasInteracted?: boolean;
  manualWidgetOpened?: boolean;
  hasChatted?: boolean;
  pageUrl?: string;
  now?: Date;
}): BufferedStayEntry {
  const now = input.now || new Date();
  const prevPending = bufferState.pendingWrites.get(input.sessionId);
  const prevRecent = bufferState.recentOverlay.get(input.sessionId);
  const prev = prevPending || prevRecent;
  const prevMaxSecs = Math.max(
    prevPending?.stayDurationSeconds || 0,
    prevRecent?.stayDurationSeconds || 0
  );

  const tabSet = new Set<string>(prev?.activeTabIds || []);
  if (input.tabId) {
    if (input.isOnline) {
      tabSet.add(input.tabId);
    } else {
      tabSet.delete(input.tabId);
    }
  }
  const resolvedOnline = input.tabId
    ? input.isOnline || tabSet.size > 0
    : input.isOnline;

  const staySecs = Math.max(1, prevMaxSecs, input.stayDurationSeconds);
  const interacted = Boolean(prev?.hasInteracted || input.hasInteracted);
  const manualOpened = Boolean(prev?.manualWidgetOpened || input.manualWidgetOpened);
  const chatted = Boolean(
    prev?.hasChatted ||
      prev?.engagementOutcome === 'chatted' ||
      input.hasChatted
  );
  const prevClosedTab =
    prev?.exitReason === 'pagehide' ||
    prev?.exitReason === 'beforeunload' ||
    prev?.exitReason === 'unload';
  const resolvedExitReason = resolvedOnline
    ? 'active'
    : prevClosedTab && input.exitReason === 'tab_hidden'
      ? prev.exitReason
      : input.exitReason || prev?.exitReason || 'pagehide';
  const engagementOutcome = computeEngagementOutcome({
    stayDurationSeconds: staySecs,
    hasInteracted: interacted,
    manualWidgetOpened: manualOpened,
    hasChatted: chatted,
  });

  const timelineQueue = [...(prevPending?.pendingTimelineEvents || [])];
  if (
    input.event &&
    input.event !== 'activity_checkpoint' &&
    input.event !== 'stay_ping'
  ) {
    timelineQueue.push({
      event: input.event,
      timestamp: now.toISOString(),
      staySeconds: staySecs,
      ...(input.pageUrl ? { pageUrl: input.pageUrl } : {}),
      ...(resolvedExitReason && !resolvedOnline ? { exitReason: resolvedExitReason } : {}),
      ...(input.tabId ? { tabId: input.tabId } : {}),
    });
  }

  const merged: BufferedStayEntry = {
    sessionId: input.sessionId,
    stayDurationSeconds: staySecs,
    lastSeenAt: now,
    isOnline: resolvedOnline,
    activeTabIds: Array.from(tabSet),
    hasInteracted: interacted,
    manualWidgetOpened: manualOpened,
    hasChatted: chatted,
    exitReason: resolvedExitReason,
    engagementOutcome,
    pendingTimelineEvents: timelineQueue.slice(-25),
  };

  bufferState.pendingWrites.set(input.sessionId, merged);

  if (
    bufferState.recentOverlay.size >= MAX_RECENT_STATE_SIZE &&
    !bufferState.recentOverlay.has(input.sessionId)
  ) {
    const oldestKey = bufferState.recentOverlay.keys().next().value;
    if (oldestKey) bufferState.recentOverlay.delete(oldestKey);
  }
  bufferState.recentOverlay.set(input.sessionId, merged);

  // Schedule a single 15s batch flush timer only when needed
  if (!bufferState.flushTimer) {
    bufferState.flushTimer = setTimeout(
      flushPendingStayUpdates,
      FLUSH_INTERVAL_MS
    );
  }

  return merged;
}

/**
 * Immediately persists a visitor exit/offline state (and multi-tab aware online flag) to MongoDB
 * so page refreshes and multi-worker instances never display a stale green dot or running timer.
 */
export async function flushVisitorExitImmediately(input: {
  sessionId: string;
  stayDurationSeconds: number;
  tabId?: string;
  event?: string;
  exitReason?: string;
  hasInteracted?: boolean;
  manualWidgetOpened?: boolean;
  hasChatted?: boolean;
  pageUrl?: string;
  now?: Date;
}): Promise<BufferedStayEntry> {
  const merged = enqueueStayTimeUpdate({
    sessionId: input.sessionId,
    stayDurationSeconds: input.stayDurationSeconds,
    isOnline: false,
    tabId: input.tabId,
    event: input.event || 'page_exit',
    exitReason: input.exitReason || 'pagehide',
    hasInteracted: input.hasInteracted,
    manualWidgetOpened: input.manualWidgetOpened,
    hasChatted: input.hasChatted,
    pageUrl: input.pageUrl,
    now: input.now,
  });

  // If another active tab for the same visitor is still open, keep only the delta buffered
  const timelineToPush = [...merged.pendingTimelineEvents];
  merged.pendingTimelineEvents = [];
  bufferState.pendingWrites.delete(input.sessionId);

  try {
    await connectDB();
    const updateOp: Record<string, any> = {
      $max: {
        stayDurationSeconds: merged.stayDurationSeconds,
        'rawWebhookPayload.visitor.stayDurationSeconds': merged.stayDurationSeconds,
      },
      $set: {
        lastSeenAt: merged.lastSeenAt,
        'rawWebhookPayload.visitor.lastSeenAt': merged.lastSeenAt.toISOString(),
        'rawWebhookPayload.visitor.isOnline': merged.isOnline,
        'rawWebhookPayload.visitor.activeTabCount': merged.activeTabIds.length,
        'rawWebhookPayload.visitor.hasInteracted': merged.hasInteracted,
        'rawWebhookPayload.visitor.exitReason': merged.exitReason,
        'rawWebhookPayload.visitor.engagementOutcome': merged.engagementOutcome,
      },
    };
    if (timelineToPush.length > 0) {
      updateOp.$push = {
        'rawWebhookPayload.visitor.visitorTimeline': {
          $each: timelineToPush,
          $slice: -50,
        },
      };
    }
    await ChatLogModel.updateOne({ senderPsid: input.sessionId }, updateOp);
  } catch (err) {
    console.warn('[StayTimeBuffer] Non-fatal immediate exit persist warning:', err);
  }

  return merged;
}

/**
 * Overlays any un-flushed in-memory stay-time updates onto ChatLog records during SSR loads.
 */
export function getBufferedStayOverlay(
  sessionId?: string
): BufferedStayEntry | undefined {
  if (!sessionId) return undefined;
  return (
    bufferState.pendingWrites.get(sessionId) ||
    bufferState.recentOverlay.get(sessionId)
  );
}

