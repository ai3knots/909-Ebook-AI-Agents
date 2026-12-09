'use server';

import { revalidatePath } from 'next/cache';
import type { IEmailAttachment } from '@/models/EmailMessage';
import { syncIncomingEmails } from '@/lib/imapSync';
import { getErrorMessage } from '@/lib/shared';
import {
  EmailCountsSummary,
  EmailListItemView,
  getEmailThread,
  listEmailsForTab,
  searchLeadsForEmail,
} from '@/services/emailCenter/emailQuery.service';
import {
  approveAndSendPendingDraft,
  dismissPendingLeadDraft,
  linkEmailThreadToLead,
  markEmailReadStatus,
  sendNewOutboundEmail,
} from '@/services/emailCenter/emailDispatch.service';

export type { EmailListItemView, EmailCountsSummary };

function safeRevalidate(paths: string[]) {
  for (const p of paths) {
    try {
      revalidatePath(p);
    } catch {}
  }
}

export async function syncEmailsAction() {
  try {
    const result = await syncIncomingEmails();
    safeRevalidate(['/emails', '/leads', '/follow-ups']);
    return result;
  } catch (error: unknown) {
    return {
      success: false,
      syncedCount: 0,
      newCount: 0,
      matchedLeadsCount: 0,
      error: getErrorMessage(error, 'Sync failed'),
    };
  }
}

export async function getEmailsAction(params: {
  tab: 'inbox' | 'sent' | 'drafts';
  search?: string;
  filter?: 'all' | 'unread' | 'needs_reply' | 'matched';
  leadId?: string;
  page?: number;
  limit?: number;
}) {
  return listEmailsForTab(params);
}

export async function getEmailThreadAction(params: { threadId?: string; leadId?: string }) {
  const res = await getEmailThread(params);
  if (res.markedRead) safeRevalidate(['/emails']);
  return { success: res.success, thread: res.thread, error: res.error };
}

export async function markEmailReadAction(emailId: string, isRead = true) {
  const res = await markEmailReadStatus(emailId, isRead);
  if (res.success) safeRevalidate(['/emails']);
  return res;
}

export async function approveAndSendDraftAction(leadId: string) {
  const res = await approveAndSendPendingDraft(leadId);
  if (res.success) safeRevalidate(['/emails', `/leads/${leadId}`, '/leads', '/follow-ups']);
  return res;
}

export async function dismissLeadDraftAction(leadId: string) {
  const res = await dismissPendingLeadDraft(leadId);
  if (res.success) safeRevalidate(['/emails', `/leads/${leadId}`, '/follow-ups']);
  return res;
}

export async function searchLeadsForEmailAction(query: string) {
  return searchLeadsForEmail(query);
}

export async function sendNewEmailAction(payload: {
  to: string;
  recipientName?: string;
  subject: string;
  body: string;
  cc?: string;
  leadId?: string;
  scenario?: string;
  attachments?: IEmailAttachment[];
}) {
  const res = await sendNewOutboundEmail(payload);
  if (res.success) {
    const paths = ['/emails', '/leads'];
    if ('leadId' in res && res.leadId) paths.push(`/leads/${res.leadId}`);
    safeRevalidate(paths);
  }
  return res;
}

export async function linkEmailToLeadAction(emailId: string, leadId: string) {
  const res = await linkEmailThreadToLead(emailId, leadId);
  if (res.success) safeRevalidate(['/emails', `/leads/${leadId}`, '/leads']);
  return res;
}
