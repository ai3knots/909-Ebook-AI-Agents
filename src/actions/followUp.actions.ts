"use server";

import { revalidatePath } from "next/cache";
import { getSessionUser } from "@/lib/auth";
import {
  dismissFollowUpDraft,
  generateManualFollowUpDraft,
  regenerateFollowUpDraft,
  sendFollowUpDraft,
} from "@/lib/followUp/drafts";
import * as followUpQueryService from "@/services/followUp/followUpQuery.service";
import * as followUpCallService from "@/services/followUp/followUpCall.service";
import { type ActionResult, fail } from "@/lib/shared";
import { getActiveBrand } from "@/lib/activeBrand";

export type {
  ScheduledCallView,
  CompletedFollowUpView,
} from "@/services/followUp/followUpQuery.service";

/** Unlike most older actions, these check the admin session themselves: they can message real customers. */
async function requireAdmin(): Promise<{ email: string } | null> {
  const user = await getSessionUser();
  return user ? { email: user.email } : null;
}

function refresh(chatId?: string) {
  try {
    revalidatePath("/follow-ups");
    if (chatId) revalidatePath(`/chats/${chatId}`);
  } catch {
    // ignore revalidation errors outside a request store
  }
}

/* -------------------------------------------------------------------------- */
/* Chat Follow-Up Draft Actions                                               */
/* -------------------------------------------------------------------------- */

export async function sendFollowUpDraftAction(chatId: string, text: string): Promise<ActionResult> {
  const admin = await requireAdmin();
  if (!admin) return fail("Not authorized.");
  try {
    const result = await sendFollowUpDraft({ chatId, text, sentBy: admin.email });
    refresh(chatId);
    return result;
  } catch (error: unknown) {
    console.error("Error sending follow-up draft:", error);
    return fail(error, "Failed to send follow-up.");
  }
}

/** Write a draft for one chat on request. It only generates; a person still reviews and sends it. */
export async function generateFollowUpDraftAction(chatId: string): Promise<ActionResult> {
  const admin = await requireAdmin();
  if (!admin) return fail("Not authorized.");
  try {
    const result = await generateManualFollowUpDraft({ chatId, requestedBy: admin.email });
    refresh(chatId);
    return result;
  } catch (error: unknown) {
    console.error("Error generating follow-up draft:", error);
    return fail(error, "Failed to generate the follow-up.");
  }
}

export async function regenerateFollowUpDraftAction(chatId: string): Promise<ActionResult> {
  const admin = await requireAdmin();
  if (!admin) return fail("Not authorized.");
  try {
    const result = await regenerateFollowUpDraft({ chatId, requestedBy: admin.email });
    refresh(chatId);
    return result;
  } catch (error: unknown) {
    console.error("Error regenerating follow-up draft:", error);
    return fail(error, "Failed to regenerate the draft.");
  }
}

export async function dismissFollowUpDraftAction(chatId: string): Promise<ActionResult> {
  const admin = await requireAdmin();
  if (!admin) return fail("Not authorized.");
  try {
    const result = await dismissFollowUpDraft({ chatId, dismissedBy: admin.email });
    refresh(chatId);
    return result;
  } catch (error: unknown) {
    console.error("Error dismissing follow-up draft:", error);
    return fail(error, "Failed to dismiss draft.");
  }
}

/* -------------------------------------------------------------------------- */
/* Scheduled & Completed Follow-Up Queries                                    */
/* -------------------------------------------------------------------------- */

export async function listScheduledCallsAction(): Promise<followUpQueryService.ScheduledCallView[]> {
  const admin = await requireAdmin();
  if (!admin) return [];
  return followUpQueryService.fetchScheduledCalls(await getActiveBrand());
}

export async function listCompletedFollowUpsAction(): Promise<
  followUpQueryService.CompletedFollowUpView[]
> {
  const admin = await requireAdmin();
  if (!admin) return [];
  return followUpQueryService.fetchCompletedFollowUps(await getActiveBrand());
}

/* -------------------------------------------------------------------------- */
/* Scheduled Voice Call Controls & Settings                                   */
/* -------------------------------------------------------------------------- */

export async function triggerScheduledCallNowAction(
  leadId: string
): Promise<ActionResult<{ conversationId?: string }>> {
  const admin = await requireAdmin();
  if (!admin) return fail("Not authorized.");
  const result = await followUpCallService.triggerScheduledCallNow(leadId);
  if (result.success) refresh();
  return result;
}

export async function rescheduleCallAction(
  leadId: string,
  preferredCallbackTime: string,
  notes?: string,
  timezone: string = "EST"
): Promise<ActionResult> {
  const admin = await requireAdmin();
  if (!admin) return fail("Not authorized.");
  const result = await followUpCallService.rescheduleLeadCall(
    leadId,
    preferredCallbackTime,
    notes,
    timezone
  );
  if (result.success) refresh();
  return result;
}

export async function cancelScheduledCallAction(
  leadId: string,
  reason?: string
): Promise<ActionResult> {
  const admin = await requireAdmin();
  if (!admin) return fail("Not authorized.");
  const result = await followUpCallService.cancelScheduledLeadCall(leadId, reason);
  if (result.success) refresh();
  return result;
}

/**
 * Toggle the follow-up feature. Only dry_run and draft are selectable here: fully
 * automatic sending ("auto") is intentionally not exposed until it is built and approved.
 */
export async function saveFollowUpSettingsAction(
  patch: followUpCallService.FollowUpSettingsPatch
): Promise<ActionResult> {
  const admin = await requireAdmin();
  if (!admin) return fail("Not authorized.");
  const result = await followUpCallService.saveFollowUpSettings(patch);
  if (result.success) refresh();
  return result;
}
