import connectDB from '@/lib/mongodb';
import EmailMessage, { IEmailAttachment } from '@/models/EmailMessage';
import Lead from '@/models/Lead';
import { escapeRegex, fail, getAuthorName, isSocialLead, ok } from '@/lib/shared';
import {
  isLegacyAdvisorPhone,
  resolveAdvisorContactConfig,
  sendLeadContextEmail,
  stripTrailingEmailSignature,
} from '@/services/chat/chatFollowUpEmail.service';

export async function markEmailReadStatus(emailId: string, isRead = true) {
  try {
    await connectDB();
    await EmailMessage.findByIdAndUpdate(emailId, { status: isRead ? 'read' : 'unread' });
    return ok();
  } catch (error: unknown) {
    return fail(error, 'Failed to update email status.');
  }
}

export async function approveAndSendPendingDraft(leadId: string) {
  try {
    await connectDB();
    const lead = await Lead.findById(leadId);
    if (!lead || !lead.emailDraft || lead.emailDraft.status !== 'pending_approval') {
      return { success: false, error: 'No pending draft found for this lead.' };
    }

    const draft = lead.emailDraft;
    const recipientEmail = draft.recipientEmail || lead.email;
    if (!recipientEmail) {
      return { success: false, error: 'Lead does not have an email address.' };
    }

    return sendLeadContextEmail({
      leadId: String(lead._id),
      to: recipientEmail,
      recipientName: draft.recipientName || getAuthorName(lead, ''),
      subject: draft.subject || 'Follow-Up Regarding Your Book Project',
      body: draft.body || '',
      advisorPhone: isLegacyAdvisorPhone(draft.advisorPhone) ? undefined : draft.advisorPhone,
      advisorEmail: draft.advisorEmail,
      scenario: draft.scenario,
      callScheduledState: draft.callScheduledState,
      scheduledTimeText: draft.scheduledTimeText,
      sentBy: 'human_approved',
    });
  } catch (error: unknown) {
    return fail(error, 'Failed to approve draft.');
  }
}

export async function dismissPendingLeadDraft(leadId: string) {
  try {
    await connectDB();
    await Lead.findByIdAndUpdate(leadId, { $set: { 'emailDraft.status': 'dismissed' } });
    return ok();
  } catch (error: unknown) {
    return fail(error, 'Failed to dismiss draft.');
  }
}

export async function sendNewOutboundEmail(payload: {
  to: string;
  recipientName?: string;
  subject: string;
  body: string;
  cc?: string;
  leadId?: string;
  scenario?: string;
  attachments?: IEmailAttachment[];
}) {
  try {
    await connectDB();
    const cleanTo = (payload.to || '').trim();
    if (!cleanTo || !cleanTo.includes('@')) {
      return { success: false, error: 'A valid recipient email address is required.' };
    }
    if (!payload.subject?.trim() || !payload.body?.trim()) {
      return { success: false, error: 'Subject line and email body cannot be empty.' };
    }

    const { sendFollowUpEmailDirect } = await import('@/lib/sendFollowUpEmail');
    const now = new Date();
    const leadDoc = payload.leadId
      ? await Lead.findById(payload.leadId)
      : await Lead.findOne({ email: new RegExp(`^${escapeRegex(cleanTo)}$`, 'i') });

    const contactConfig = await resolveAdvisorContactConfig(isSocialLead(leadDoc) ? 'smm' : 'live');
    const cleanBody = stripTrailingEmailSignature(
      payload.body.trim(),
      contactConfig.advisorEmail,
      contactConfig.advisorPhone
    );

    const sendResult = await sendFollowUpEmailDirect({
      to: cleanTo,
      recipientName: payload.recipientName || 'Author',
      subject: payload.subject.trim(),
      body: cleanBody,
      advisorName: contactConfig.advisorName,
      advisorPhone: contactConfig.advisorPhone,
      advisorEmail: contactConfig.advisorEmail,
      cc: payload.cc?.trim() || contactConfig.ccEmail,
      attachments: payload.attachments,
    });

    const effectiveLeadId = leadDoc?._id;
    const outMsgId =
      sendResult.messageId ||
      `<mph-out-${Date.now()}-${effectiveLeadId || 'indep'}@marketingandpublishinghousellc.com>`;

    await Promise.all([
      leadDoc
        ? Lead.updateOne(
            { _id: leadDoc._id },
            {
              $set: {
                lastEmailSentAt: now,
                lastEmailSubject: payload.subject.trim(),
                ...(payload.scenario ? { lastEmailScenario: payload.scenario } : {}),
                ...(!leadDoc.email || !leadDoc.email.includes('@') ? { email: cleanTo } : {}),
              },
              $push: {
                emailHistory: {
                  $each: [
                    {
                      recipientEmail: cleanTo,
                      recipientName: payload.recipientName || getAuthorName(leadDoc),
                      subject: payload.subject.trim(),
                      body: cleanBody,
                      advisorName: contactConfig.advisorName,
                      advisorPhone: contactConfig.advisorPhone,
                      advisorEmail: sendResult.advisorEmail || contactConfig.advisorEmail,
                      ccEmail: sendResult.cc,
                      scenario: (payload.scenario as any) || 'general',
                      sentBy: 'human_approved',
                      messageId: sendResult.messageId,
                      attachments: payload.attachments || [],
                      sentAt: now,
                    },
                  ],
                  $position: 0,
                },
              },
            }
          )
        : Promise.resolve(),
      EmailMessage.create({
        messageId: outMsgId,
        threadId: outMsgId,
        leadId: effectiveLeadId,
        direction: 'outbound',
        status: 'sent',
        from: { name: contactConfig.advisorName, address: sendResult.from || contactConfig.advisorEmail },
        to: [{ name: payload.recipientName || '', address: cleanTo }],
        cc: sendResult.cc ? [{ address: sendResult.cc }] : [],
        replyTo: sendResult.advisorEmail || contactConfig.advisorEmail,
        subject: payload.subject.trim(),
        textBody: cleanBody,
        snippet: cleanBody.replace(/\s+/g, ' ').substring(0, 180),
        attachments: payload.attachments || [],
        scenario: payload.scenario || (effectiveLeadId ? 'general' : undefined),
        sentBy: 'human_approved',
        sentAt: now,
      }),
    ]);

    return {
      success: true,
      messageId: sendResult.messageId,
      leadId: effectiveLeadId ? String(effectiveLeadId) : undefined,
      isLinkedToLead: Boolean(effectiveLeadId),
    };
  } catch (error: unknown) {
    console.error('[sendNewOutboundEmail error]', error);
    return fail(error, 'Failed to dispatch email.');
  }
}

export async function linkEmailThreadToLead(emailId: string, leadId: string) {
  try {
    await connectDB();
    const [emailMsg, lead] = await Promise.all([
      EmailMessage.findById(emailId),
      Lead.findById(leadId),
    ]);
    if (!emailMsg) return { success: false, error: 'Email message not found.' };
    if (!lead) return { success: false, error: 'Lead not found.' };

    await EmailMessage.updateMany({ threadId: emailMsg.threadId }, { $set: { leadId: lead._id } });

    const existsInLead = (lead.emailHistory || []).some(
      (e: any) => e.messageId && e.messageId === emailMsg.messageId
    );
    if (!existsInLead) {
      const contactConfig = await resolveAdvisorContactConfig('live');
      await Lead.updateOne(
        { _id: lead._id },
        {
          $set: {
            ...(emailMsg.direction === 'inbound'
              ? { lastEmailReceivedAt: emailMsg.sentAt || new Date() }
              : { lastEmailSentAt: emailMsg.sentAt || new Date() }),
            lastEmailSubject: emailMsg.subject,
          },
          $push: {
            emailHistory: {
              $each: [
                {
                  recipientEmail:
                    emailMsg.direction === 'inbound'
                      ? emailMsg.from.address
                      : emailMsg.to[0]?.address || '',
                  recipientName: getAuthorName(lead),
                  subject: emailMsg.subject,
                  body: emailMsg.textBody || emailMsg.snippet,
                  advisorEmail: contactConfig.advisorEmail,
                  scenario: emailMsg.scenario as any,
                  sentBy: emailMsg.sentBy as any,
                  messageId: emailMsg.messageId,
                  sentAt: emailMsg.sentAt || new Date(),
                },
              ],
              $position: 0,
            },
          },
        }
      );
    }

    return ok();
  } catch (error: unknown) {
    return fail(error, 'Failed to link email to lead.');
  }
}
