import connectDB from '@/lib/mongodb';
import ChatLogModel from '@/models/ChatLog';
import LeadModel, { ILeadEmailHistoryEntry, LeadEmailScenario } from '@/models/Lead';
import CallLogModel from '@/models/CallLog';
import { fail, getAuthorName, isSocialLead } from '@/lib/shared';
import { isLegacyAdvisorPhone, resolveAdvisorContactConfig } from './advisorConfig';
import { stripTrailingEmailSignature } from './emailTextHelpers';
import { inspectLeadCallAndReachabilityState } from './reachabilityState';

/**
 * Dispatches an email for a Lead via SMTP, records it into lead.emailHistory &
 * lead.lastEmailSentAt, and synchronizes ChatLog.followUpEmailDraft if linked.
 */
export async function sendLeadContextEmail(params: {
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
  sourceCallLogId?: string;
  sourceConversationId?: string;
  sentBy?: 'human_approved' | 'alex_auto' | 'manual_general';
}): Promise<{
  success: boolean;
  messageId?: string;
  sentAt?: Date;
  advisorEmail?: string;
  ccEmail?: string;
  error?: string;
}> {
  try {
    await connectDB();

    const cleanTo = (params.to || '').trim();
    if (!cleanTo || !cleanTo.includes('@')) {
      return { success: false, error: 'Please provide a valid recipient email address.' };
    }
    if (!params.subject?.trim() || !params.body?.trim()) {
      return { success: false, error: 'Email subject and message body are required.' };
    }

    const lead = await LeadModel.findById(params.leadId);
    const contactConfig = await resolveAdvisorContactConfig(isSocialLead(lead) ? 'smm' : 'live');
    const resolvedAdvisorName = contactConfig.advisorName;
    const resolvedAdvisorPhone = !isLegacyAdvisorPhone(params.advisorPhone)
      ? params.advisorPhone!.trim()
      : contactConfig.advisorPhone;
    const resolvedAdvisorEmail = params.advisorEmail?.trim() || contactConfig.advisorEmail;
    const cleanBody = stripTrailingEmailSignature(
      params.body.trim(),
      resolvedAdvisorEmail,
      resolvedAdvisorPhone
    );

    const { sendFollowUpEmailDirect } = await import('@/lib/sendFollowUpEmail');
    const sendResult = await sendFollowUpEmailDirect({
      to: cleanTo,
      recipientName: params.recipientName || 'Author',
      subject: params.subject.trim(),
      body: cleanBody,
      advisorName: resolvedAdvisorName,
      advisorPhone: resolvedAdvisorPhone,
      advisorEmail: resolvedAdvisorEmail,
      cc: params.cc?.trim() || contactConfig.ccEmail,
    });

    const now = new Date();

    if (lead) {
      await syncLeadAndSideEffectsAfterSend({
        lead,
        params,
        cleanTo,
        cleanBody,
        resolvedAdvisorName,
        resolvedAdvisorPhone,
        resolvedAdvisorEmail,
        sendResult,
        now,
      });
    }

    return {
      success: true,
      messageId: sendResult.messageId,
      sentAt: now,
      advisorEmail: sendResult.advisorEmail || resolvedAdvisorEmail,
      ccEmail: sendResult.cc,
    };
  } catch (error: unknown) {
    console.error('❌ [LeadContextEmail] Failed to deliver email:', error);
    return fail(error, 'Failed to send email.');
  }
}

async function syncLeadAndSideEffectsAfterSend({
  lead,
  params,
  cleanTo,
  cleanBody,
  resolvedAdvisorName,
  resolvedAdvisorPhone,
  resolvedAdvisorEmail,
  sendResult,
  now,
}: {
  lead: any;
  params: Parameters<typeof sendLeadContextEmail>[0];
  cleanTo: string;
  cleanBody: string;
  resolvedAdvisorName: string;
  resolvedAdvisorPhone: string;
  resolvedAdvisorEmail: string;
  sendResult: any;
  now: Date;
}) {
  const state = inspectLeadCallAndReachabilityState(lead);
  const effectiveScenario: LeadEmailScenario = params.scenario || state.detectedScenario;
  const effectiveScheduledState = params.callScheduledState || state.callScheduledState;
  const effectiveScheduledText = params.scheduledTimeText || state.scheduledTimeText;
  const effectiveCallLogId = params.sourceCallLogId || lead.emailDraft?.sourceCallLogId;
  const effectiveConversationId =
    params.sourceConversationId ||
    lead.emailDraft?.sourceConversationId ||
    lead.lastConversationId;

  const historyEntry: ILeadEmailHistoryEntry = {
    recipientEmail: cleanTo,
    recipientName: params.recipientName || getAuthorName(lead),
    subject: params.subject.trim(),
    body: cleanBody,
    advisorName: resolvedAdvisorName,
    advisorPhone: resolvedAdvisorPhone,
    advisorEmail: sendResult.advisorEmail || resolvedAdvisorEmail,
    ccEmail: sendResult.cc,
    scenario: effectiveScenario,
    callScheduledState: effectiveScheduledState,
    scheduledTimeText: effectiveScheduledText,
    sentBy: params.sentBy || 'human_approved',
    messageId: sendResult.messageId,
    sourceCallLogId: effectiveCallLogId,
    sourceConversationId: effectiveConversationId,
    sentAt: now,
  };

  const setFields: Record<string, any> = {
    lastEmailSentAt: now,
    lastEmailSubject: params.subject.trim(),
    lastEmailScenario: effectiveScenario,
    emailDraft: {
      status: 'sent',
      recipientEmail: cleanTo,
      recipientName: historyEntry.recipientName,
      subject: params.subject.trim(),
      body: cleanBody,
      advisorName: resolvedAdvisorName,
      advisorPhone: resolvedAdvisorPhone,
      advisorEmail: sendResult.advisorEmail || resolvedAdvisorEmail,
      ccEmail: sendResult.cc,
      scenario: effectiveScenario,
      callScheduledState: effectiveScheduledState,
      scheduledTimeText: effectiveScheduledText,
      sourceCallLogId: effectiveCallLogId,
      sourceConversationId: effectiveConversationId,
      generatedAt: lead.emailDraft?.generatedAt || now,
      sentAt: now,
      sentBy: params.sentBy || 'human_approved',
    },
  };

  if (!lead.email || !lead.email.includes('@')) {
    setFields.email = cleanTo;
  }

  await LeadModel.updateOne(
    { _id: lead._id },
    {
      $set: setFields,
      $push: { emailHistory: { $each: [historyEntry], $position: 0 } },
    }
  );

  const sideEffects: Promise<any>[] = [];

  if (effectiveCallLogId) {
    sideEffects.push(
      CallLogModel.updateOne(
        { _id: effectiveCallLogId },
        { $set: { contextEmailStatus: 'sent', contextEmailProcessedAt: now } }
      ).catch(() => null)
    );
  }

  sideEffects.push(
    import('@/lib/notifications').then(({ createSystemNotification }) =>
      createSystemNotification({
        type: 'email_sent',
        severity: 'success',
        title: `Email Sent — ${historyEntry.recipientName}`,
        message: `${params.sentBy === 'alex_auto' ? 'Auto-sent by AI' : 'Sent'} to ${cleanTo}: "${params.subject.trim()}"`,
        leadId: String(lead._id),
        callLogId: effectiveCallLogId,
        chatId: params.chatId,
        linkUrl: `/leads/${lead._id}`,
        metadata: {
          recipientEmail: cleanTo,
          subject: params.subject.trim(),
          sentBy: params.sentBy || 'human_approved',
          messageId: sendResult.messageId,
        },
        dedupeKey: effectiveCallLogId ? `email_sent_${effectiveCallLogId}` : undefined,
      }).catch(() => null)
    )
  );

  sideEffects.push(
    import('@/models/EmailMessage')
      .then(({ default: EmailMessageModel }) => {
        const outMsgId =
          sendResult.messageId ||
          `<mph-out-${Date.now()}-${lead._id}@marketingandpublishinghousellc.com>`;
        return EmailMessageModel.create({
          messageId: outMsgId,
          threadId: outMsgId,
          leadId: lead._id,
          direction: 'outbound',
          status: 'sent',
          from: {
            name: resolvedAdvisorName,
            address: sendResult.from || resolvedAdvisorEmail,
          },
          to: [{ name: historyEntry.recipientName, address: cleanTo }],
          cc: sendResult.cc ? [{ address: sendResult.cc }] : [],
          replyTo: sendResult.advisorEmail || resolvedAdvisorEmail,
          subject: params.subject.trim(),
          textBody: cleanBody,
          snippet: cleanBody.replace(/\s+/g, ' ').substring(0, 180),
          scenario: effectiveScenario,
          callScheduledState: effectiveScheduledState,
          scheduledTimeText: effectiveScheduledText,
          sentBy: params.sentBy || 'human_approved',
          sentAt: now,
        });
      })
      .catch((recErr) => {
        console.error('[EmailMessage log error]', recErr);
      })
  );

  const chatFilter = params.chatId
    ? { _id: params.chatId }
    : {
        $or: [{ leadId: lead._id }, ...(lead.senderPsid ? [{ senderPsid: lead.senderPsid }] : [])],
      };

  sideEffects.push(
    ChatLogModel.updateMany(chatFilter, {
      $set: {
        'followUpEmailDraft.status': 'sent',
        'followUpEmailDraft.recipientEmail': cleanTo,
        'followUpEmailDraft.recipientName': historyEntry.recipientName,
        'followUpEmailDraft.subject': params.subject.trim(),
        'followUpEmailDraft.body': cleanBody,
        'followUpEmailDraft.sentAt': now,
        'followUpEmailDraft.sentBy': params.sentBy || 'human_approved',
        'followUpEmailDraft.advisorName': resolvedAdvisorName,
        'followUpEmailDraft.advisorPhone': resolvedAdvisorPhone,
        'followUpEmailDraft.advisorEmail': sendResult.advisorEmail || resolvedAdvisorEmail,
        'followUpEmailDraft.ccEmail': sendResult.cc,
        followUpRequired: false,
      },
    }).catch(() => null)
  );

  await Promise.all(sideEffects);
}
