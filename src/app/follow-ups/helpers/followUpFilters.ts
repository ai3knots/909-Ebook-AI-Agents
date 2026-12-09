import type { DraftView } from "@/lib/followUp/drafts";
import type { CompletedFollowUpView, ScheduledCallView } from "@/actions/followUp.actions";
import { parseTargetDate } from "@/lib/callScheduleHelper";

export type FollowUpMainTab = "chat" | "call" | "completed";
export type ChatFollowUpSubFilter = "actionable" | "dryRun" | "blocked";
export type CallFollowUpSubFilter = "all" | "due" | "upcoming";

export function filterDraftsByQuery(drafts: DraftView[], searchQuery: string): DraftView[] {
  const q = searchQuery.trim().toLowerCase();
  if (!q) return drafts;
  return drafts.filter(
    (d) =>
      d.text.toLowerCase().includes(q) ||
      Boolean(d.authorName && d.authorName.toLowerCase().includes(q)) ||
      d.senderPsid.toLowerCase().includes(q)
  );
}

export function isOverdueOrActionableCall(call: ScheduledCallView, nowMs: number): boolean {
  if (
    call.followUpStatus === "manual_redial_recommended" ||
    call.followUpStatus === "manual_review_required" ||
    call.followUpStatus === "overdue_needs_review" ||
    call.callStatus === "overdue"
  ) {
    return true;
  }
  const parsed = parseTargetDate(
    call.preferredCallbackTime,
    call.updatedAt,
    call.callDelayMinutes,
    call.phoneNumber
  );
  return Boolean(parsed && parsed.getTime() <= nowMs);
}

export function countOverdueCalls(scheduledCalls: ScheduledCallView[], nowMs = Date.now()): number {
  return scheduledCalls.filter((c) => isOverdueOrActionableCall(c, nowMs)).length;
}

export function filterScheduledCalls(
  scheduledCalls: ScheduledCallView[],
  callFilter: CallFollowUpSubFilter,
  searchQuery: string,
  nowMs = Date.now()
): ScheduledCallView[] {
  const q = searchQuery.trim().toLowerCase();

  return scheduledCalls.filter((c) => {
    const needsHumanReview =
      c.followUpStatus === "manual_redial_recommended" ||
      c.followUpStatus === "manual_review_required";
    const parsed = parseTargetDate(
      c.preferredCallbackTime,
      c.updatedAt,
      c.callDelayMinutes,
      c.phoneNumber
    );

    if (callFilter === "due") {
      if (!needsHumanReview && (!parsed || parsed.getTime() > nowMs)) return false;
    } else if (callFilter === "upcoming") {
      if (needsHumanReview) return false;
      if (parsed && parsed.getTime() <= nowMs) return false;
    }

    if (!q) return true;
    return (
      c.name.toLowerCase().includes(q) ||
      c.phoneNumber.toLowerCase().includes(q) ||
      Boolean(c.bookTopic && c.bookTopic.toLowerCase().includes(q)) ||
      Boolean(c.followUpNotes && c.followUpNotes.toLowerCase().includes(q))
    );
  });
}

export function filterCompletedFollowUps(
  items: CompletedFollowUpView[],
  completedFilter: string,
  searchQuery: string
): CompletedFollowUpView[] {
  const q = searchQuery.trim().toLowerCase();
  return items.filter((item) => {
    if (completedFilter !== "all" && item.status !== completedFilter) return false;
    if (!q) return true;
    return (
      item.name.toLowerCase().includes(q) ||
      item.phoneNumber.toLowerCase().includes(q) ||
      Boolean(item.outcomeSummary && item.outcomeSummary.toLowerCase().includes(q)) ||
      Boolean(item.errorReason && item.errorReason.toLowerCase().includes(q)) ||
      Boolean(item.bookTopic && item.bookTopic.toLowerCase().includes(q))
    );
  });
}

export function countCompletedByStatus(items: CompletedFollowUpView[]): Record<string, number> {
  const counts: Record<string, number> = {
    completed: 0,
    voicemail: 0,
    failed: 0,
    skipped: 0,
    cancelled: 0,
  };
  for (const item of items) {
    if (item.status in counts) counts[item.status] += 1;
  }
  return counts;
}
