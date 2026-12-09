'use server';

import { revalidatePath } from 'next/cache';
import type { LeadEmailScenario } from '@/models/Lead';
import {
  dismissFollowUpEmailDraft,
  generateFollowUpEmailDraft,
  generateLeadContextEmailDraft,
  getEmailHumanApprovalRequired,
  resolveAdvisorContactConfig,
  sendLeadContextEmail,
  setEmailHumanApprovalRequired,
} from '@/services/chat/chatFollowUpEmail.service';
import {
  dismissLeadEmailDraft,
  FollowUpEmailActionResult,
  loadLeadEmailContextPreview,
  saveLeadEmailDraft,
  sendChatFollowUpEmail,
  updateChatFollowUpDraft,
} from '@/services/chat/followUpEmailActions.service';
import { fail, ok, serializeDoc } from '@/lib/shared';

export type { FollowUpEmailActionResult };

function safeRevalidate(paths: string[]) {
  for (const p of paths) {
    try {
      revalidatePath(p);
    } catch {}
  }
}

export async function getFollowUpMailDefaultsAction() {
  return resolveAdvisorContactConfig('live');
}

export async function generateFollowUpEmailDraftAction(
  chatId: string,
  force = false
): Promise<FollowUpEmailActionResult> {
  try {
    const result = await generateFollowUpEmailDraft(chatId, { force });
    if (result.success) safeRevalidate(['/new-live-chat', `/chats/${chatId}`]);
    return result;
  } catch (error: unknown) {
    return fail(error, 'Failed to generate email draft.');
  }
}

export async function updateFollowUpEmailDraftAction(params: {
  chatId: string;
  subject?: string;
  body?: string;
  recipientEmail?: string;
  advisorEmail?: string;
  ccEmail?: string;
}) {
  const res = await updateChatFollowUpDraft(params);
  if (res.success) {
    const paths = ['/new-live-chat', '/emails'];
    if ('leadId' in res && res.leadId) paths.push(`/leads/${res.leadId}`);
    safeRevalidate(paths);
  }
  return res;
}

export async function saveLeadEmailDraftAction(params: {
  leadId: string;
  to?: string;
  subject: string;
  body: string;
  advisorEmail?: string;
  cc?: string;
  scenario?: LeadEmailScenario;
}) {
  const res = await saveLeadEmailDraft(params);
  if (res.success) {
    safeRevalidate([`/leads/${params.leadId}`, '/leads', '/emails', '/new-live-chat']);
  }
  return res;
}

export async function sendFollowUpEmailAction(params: {
  chatId: string;
  to: string;
  recipientName?: string;
  subject: string;
  body: string;
  advisorPhone?: string;
  advisorEmail?: string;
  cc?: string;
}): Promise<FollowUpEmailActionResult> {
  const res = await sendChatFollowUpEmail(params);
  if (res.success) {
    const paths = ['/new-live-chat', `/chats/${params.chatId}`, '/follow-ups', '/leads'];
    if (res.leadId) paths.push(`/leads/${res.leadId}`);
    safeRevalidate(paths);
  }
  return res;
}

export async function dismissFollowUpEmailAction(chatId: string) {
  try {
    const result = await dismissFollowUpEmailDraft(chatId);
    safeRevalidate(['/new-live-chat']);
    return result;
  } catch (error: unknown) {
    return fail(error, 'Failed to dismiss follow-up email.');
  }
}

export async function getEmailApprovalSettingAction() {
  const emailHumanApprovalRequired = await getEmailHumanApprovalRequired();
  return { emailHumanApprovalRequired };
}

export async function updateEmailApprovalSettingAction(required: boolean) {
  try {
    const emailHumanApprovalRequired = await setEmailHumanApprovalRequired(required);
    safeRevalidate(['/leads', '/follow-ups', '/new-live-chat']);
    return ok({ emailHumanApprovalRequired });
  } catch (error: unknown) {
    return fail(error, 'Failed to update email approval setting.');
  }
}

export async function getLeadEmailContextPreviewAction(leadId: string) {
  return loadLeadEmailContextPreview(leadId);
}

export async function generateLeadContextEmailAction(
  leadId: string,
  options?: {
    mode?: 'auto' | LeadEmailScenario;
    customInstruction?: string;
    includePrices?: boolean;
    selectedPlan?: 'all' | 'kickstarter' | 'nationwide' | 'global';
  }
) {
  try {
    const result = await generateLeadContextEmailDraft(leadId, {
      mode: options?.mode || 'auto',
      customInstruction: options?.customInstruction,
      includePrices: options?.includePrices,
      selectedPlan: options?.selectedPlan,
      triggerSource: 'manual_regenerate',
      autoDispatchIfAllowed: false,
    });
    if (result.success) safeRevalidate([`/leads/${leadId}`, '/leads', '/follow-ups']);
    return { ...result, draft: result.draft ? serializeDoc(result.draft) : undefined };
  } catch (error: unknown) {
    return fail(error, 'Failed to generate context email.');
  }
}

export async function sendLeadContextEmailAction(payload: {
  leadId: string;
  chatId?: string;
  to: string;
  recipientName?: string;
  subject: string;
  body: string;
  advisorPhone?: string;
  advisorEmail?: string;
  cc?: string;
  scenario?: LeadEmailScenario;
  callScheduledState?: 'scheduled' | 'not_scheduled';
  scheduledTimeText?: string;
  sentBy?: 'human_approved' | 'alex_auto' | 'manual_general';
}) {
  try {
    const result = await sendLeadContextEmail(payload);
    if (result.success) {
      safeRevalidate([`/leads/${payload.leadId}`, '/leads', '/follow-ups', '/new-live-chat']);
    }
    return { ...result, sentAt: result.sentAt ? result.sentAt.toISOString() : undefined };
  } catch (error: unknown) {
    return fail(error, 'Failed to send email.');
  }
}

export async function dismissLeadEmailDraftAction(leadId: string) {
  const res = await dismissLeadEmailDraft(leadId);
  if (res.success) safeRevalidate([`/leads/${leadId}`, '/follow-ups']);
  return res;
}
