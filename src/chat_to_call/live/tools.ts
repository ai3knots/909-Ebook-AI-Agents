import { tool } from '@langchain/core/tools';
import { z } from 'zod';
import connectDB from '@/lib/mongodb';
import LeadModel from '@/models/Lead';
import ChatLogModel from '@/models/ChatLog';
import { validateLeadContact } from '@/lib/leadValidator';
import { initiateChatToCall } from '@/lib/chatToCall';
import { activeChatSessionStore } from './contextStore';
import { inngest } from '@/inngest/client';
import { parseScheduleRequest } from '@/lib/dateParser';
import { getActiveChatToCallCredentials } from '@/actions/chatToCallConfig.actions';
import { sendProposalEmailDirect } from '@/lib/sendProposalEmail';
import { LIVE_CHAT_ADVISOR } from '@/lib/liveChatAdvisorConfig';

/**
 * Live Tool 1: validate_and_save_lead
 */
export const saveLeadInfoTool = tool(
  async ({ fullName, email, phoneNumber, bookTopic, writingStage, callReason, preferredContactTime }) => {
    try {
      const validation = await validateLeadContact({
        name: fullName || 'Author',
        email: email,
        phone: phoneNumber,
      });

      if (!validation.isValid) {
        console.warn(`⚠️ [Live Chat Tool] Validation failed:`, validation.errors);
        return JSON.stringify({
          success: false,
          errors: validation.errors,
          message: `The provided information is incomplete or invalid: ${validation.errors.join(' ')} Please ask the user politely to correct these specific issues.`,
        });
      }

      await connectDB();

      const names = (fullName || 'Author').trim().split(' ');
      const firstName = names[0] || 'Author';
      const lastName = names.slice(1).join(' ') || '';

      const queryFilter = validation.cleanEmail
        ? {
            $or: [
              { phoneNumber: validation.cleanPhone },
              { email: validation.cleanEmail },
            ],
          }
        : { phoneNumber: validation.cleanPhone };

      const updatedLead = await LeadModel.findOneAndUpdate(
        queryFilter,
        {
          $set: {
            firstName,
            lastName,
            email: validation.cleanEmail,
            phoneNumber: validation.cleanPhone,
            bookTopic: bookTopic || 'Not specified',
            writingStage: (writingStage || 'idea').toLowerCase().replace(/\s+/g, '_'),
            context: callReason || 'Captured during website live chat',
            ...(preferredContactTime ? { preferredCallbackTime: preferredContactTime } : {}),
            status: 'new',
            leadSource: 'Website Live Chat',
          },
        },
        { upsert: true, new: true, setDefaultsOnInsert: true }
      );

      console.log(`✅ [Live Chat Tool] Lead successfully saved/updated: ${updatedLead._id}`);

      // Link lead to active ChatLog
      const currentSessionId = activeChatSessionStore.getStore()?.sessionId;
      if (currentSessionId) {
        await ChatLogModel.findOneAndUpdate(
          { senderPsid: currentSessionId },
          { $set: { leadId: updatedLead._id } }
        );
      }

      return JSON.stringify({
        success: true,
        message: 'Lead contact information has been verified and saved to CRM.',
        leadId: updatedLead._id.toString(),
        cleanPhone: validation.cleanPhone,
        cleanEmail: validation.cleanEmail,
        preferredContactTime: preferredContactTime || null,
      });
    } catch (error: any) {
      console.error('❌ [Live Chat Tool] Error saving lead info:', error.message);
      return JSON.stringify({ success: false, error: error.message });
    }
  },
  {
    name: 'validate_and_save_lead',
    description: 'Validates and records author contact details into the CRM system. Valid US phone number is required; email address is optional. MUST be called once phone number is collected from the author.',
    schema: z.object({
      fullName: z.string().optional().describe('Full name of the author if known, or "Author"'),
      email: z.string().optional().describe('Email address of the author if provided (optional)'),
      phoneNumber: z.string().describe('Valid US phone number of the author (required)'),
      bookTopic: z.string().optional().describe('Book topic, title, or genre if mentioned'),
      writingStage: z.string().optional().describe('Writing stage (e.g. idea, rough_draft, completed_manuscript)'),
      callReason: z.string().optional().describe('Brief reason for the call or publishing goals'),
      preferredContactTime: z.string().optional().describe('Preferred day/time for callback if specified'),
    }),
  }
);

/**
 * Live Tool 2: send_email
 * Sends official Website Live Chat pricing proposal ($699, $999, $1,799).
 */
export const sendEmailTool = tool(
  async ({ to, recipientName, subject, selectedPlan, bookTitle }) => {
    try {
      console.log(`📧 [Live Chat Tool] Triggering email proposal to ${to} for plan "${selectedPlan || 'General'}"`);

      const cleanEmail = (to || '').trim();
      const emailRegex = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
      if (!cleanEmail || !emailRegex.test(cleanEmail)) {
        return JSON.stringify({
          success: false,
          error: 'INVALID_EMAIL',
          message: `"${to}" is not a complete email address (missing domain like @gmail.com). Please ask the author for their complete email address.`,
        });
      }

      const planDisplay = (selectedPlan || 'Global').charAt(0).toUpperCase() + (selectedPlan || 'Global').slice(1);
      const cleanSubject = subject || `Your ${planDisplay} Publishing Proposal — Marketing And Publishing House LLC`;

      const normalizedPlan = (selectedPlan || 'global').toLowerCase().trim() as any;

      const emailResult = await sendProposalEmailDirect({
        to: cleanEmail,
        recipientName: recipientName || 'Author',
        subject: cleanSubject,
        plan: normalizedPlan,
        advisorName: LIVE_CHAT_ADVISOR.name,
        channel: 'live',
        phone: '(972) 961-2852',
      });

      return JSON.stringify({
        success: emailResult.success,
        message: emailResult.success
          ? `Official publishing proposal email successfully sent to ${cleanEmail}.`
          : `Email delivery failed: ${emailResult.error}`,
      });
    } catch (error: any) {
      console.error('❌ [Live Chat Tool] Error sending email:', error.message);
      return JSON.stringify({ success: false, error: error.message });
    }
  },
  {
    name: 'send_email',
    description: `PASSIVE TOOL ONLY: Sends official publishing proposal email to the author. MUST ONLY be called if the author explicitly asks: "Can you email me the plans?" or "Email me the proposal". ${LIVE_CHAT_ADVISOR.name} must NEVER proactively suggest using this tool.`,
    schema: z.object({
      to: z.string().describe('Recipient email address (e.g. author@gmail.com)'),
      recipientName: z.string().optional().describe('Recipient full name'),
      subject: z.string().optional().describe('Subject line of the email'),
      selectedPlan: z.string().optional().describe('Specific publishing plan requested (e.g. "Kickstarter", "Nationwide", "Global")'),
      bookTitle: z.string().optional().describe('Title or working title of the book'),
    }),
  }
);

/**
 * Live Tool 3: trigger_live_outbound_call
 * Autonomously dials author with Website Live Chat ElevenLabs Voice Agent.
 */
export const triggerLiveOutboundCallTool = tool(
  async ({ phoneNumber, fullName, email, bookTopic, writingStage, callReason }) => {
    try {
      const currentSessionId = activeChatSessionStore.getStore()?.sessionId;
      if (!currentSessionId) {
        throw new Error('Active session ID not found in execution context.');
      }

      console.log(`📞 [Live Chat Tool] Triggering autonomous Live Chat outbound call to ${phoneNumber} for session ${currentSessionId}`);

      // Fetch dedicated Live Chat voice credentials
      const { agentId, agentPhoneNumberId } = await getActiveChatToCallCredentials('live');

      const result = await initiateChatToCall({
        sessionId: currentSessionId,
        phoneNumber,
        fullName,
        email,
        bookTopic,
        writingStage,
        callReason,
        agentId,
        agentPhoneNumberId,
        channel: 'live',
        triggerSource: 'chat_to_call_live_web',
      });

      if (!result.success) {
        console.warn(`⚠️ [Live Chat Tool] Call trigger failed:`, result.error);
        return JSON.stringify({
          success: false,
          error: result.error,
          message: `The call could not connect right now: ${result.error}. Apologize calmly and offer fallback: "I apologize, it looks like the call couldn't connect right now. Would you prefer I try calling you again, or would you like to schedule a specific time that works best for you?"`,
        });
      }

      // Mark call triggered in active chat log
      await ChatLogModel.findOneAndUpdate(
        { senderPsid: currentSessionId },
        {
          $set: {
            chatOutcome: 'Call Triggered',
            'agentContext.callTriggered': true,
            'agentContext.callTriggeredAt': new Date(),
            updatedAt: new Date(),
          },
        }
      );

      return JSON.stringify({
        success: true,
        message: `Outbound call to ${result.dialedPhone} has been placed successfully via Live Chat Voice Agent ${LIVE_CHAT_ADVISOR.name}! Let the user know warmly that their phone is ringing right now.`,
        callLogId: result.callLogId,
        dialedPhone: result.dialedPhone,
      });
    } catch (error: any) {
      console.error('❌ [Live Chat Tool] Fatal error triggering outbound call:', error.message);
      return JSON.stringify({
        success: false,
        error: error.message,
        message: 'Could not connect the call due to a temporary network issue. Offer to schedule a callback instead.',
      });
    }
  },
  {
    name: 'trigger_live_outbound_call',
    description: `AUTONOMOUS CALL INITIATOR FOR WEBSITE LIVE CHAT: Immediately rings the author on their phone using the dedicated Website Live Chat Voice Agent ${LIVE_CHAT_ADVISOR.name}. MUST be called IMMEDIATELY whenever the author provides their phone number in the chat.`,
    schema: z.object({
      phoneNumber: z.string().describe('Valid US phone number of the author to dial immediately'),
      fullName: z.string().optional().describe('Full name of the author'),
      email: z.string().optional().describe('Email address of the author if known'),
      bookTopic: z.string().optional().describe('Book topic, title, or genre discussed in chat'),
      writingStage: z.string().optional().describe('Manuscript stage (e.g. completed_manuscript, rough_draft, idea)'),
      callReason: z.string().optional().describe('Context or topic for the consultation call'),
    }),
  }
);

/**
 * Live Tool 4: schedule_followup_call
 */
export const scheduleFollowupCallTool = tool(
  async ({ phoneNumber, fullName, preferredDayTime, timezone, notes }) => {
    try {
      const currentSessionId = activeChatSessionStore.getStore()?.sessionId;
      const parsed = await parseScheduleRequest(preferredDayTime || 'tomorrow');
      const scheduledFor = parsed?.scheduledIso ? new Date(parsed.scheduledIso) : new Date(Date.now() + 24 * 60 * 60 * 1000);

      console.log(`📅 [Live Chat Tool] Scheduling follow-up call for ${phoneNumber} at ${scheduledFor.toISOString()}`);

      const { agentId, agentPhoneNumberId } = await getActiveChatToCallCredentials('live');

      const inngestEvent = await inngest.send({
        name: 'call/schedule.initiated',
        data: {
          sessionId: currentSessionId,
          phoneNumber,
          fullName: fullName || 'Author',
          scheduledFor: scheduledFor.toISOString(),
          timezone: timezone || 'EST',
          notes: notes || 'Scheduled via Website Live Chat',
          channel: 'live',
          agentId,
          agentPhoneNumberId,
        },
      });

      if (currentSessionId) {
        await ChatLogModel.findOneAndUpdate(
          { senderPsid: currentSessionId },
          {
            $set: {
              chatOutcome: 'Follow-up Scheduled',
              followUpRequired: true,
              'agentContext.scheduledCallTime': scheduledFor,
              updatedAt: new Date(),
            },
          }
        );
      }

      return JSON.stringify({
        success: true,
        message: `Follow-up call has been scheduled for ${scheduledFor.toLocaleString()} (${timezone || 'EST'}). Inngest Event ID: ${inngestEvent?.ids?.[0] || 'ok'}`,
        scheduledFor: scheduledFor.toISOString(),
      });
    } catch (error: any) {
      console.error('❌ [Live Chat Tool] Error scheduling follow-up call:', error.message);
      return JSON.stringify({ success: false, error: error.message });
    }
  },
  {
    name: 'schedule_followup_call',
    description: 'Schedules a future consultation phone call for the author when they specify a future day or time. MUST be called when author provides a preferred future time.',
    schema: z.object({
      phoneNumber: z.string().describe('Valid US phone number of the author to call'),
      fullName: z.string().optional().describe('Full name of the author'),
      preferredDayTime: z.string().describe('Day and time requested by the author (e.g. "tomorrow at 3 PM", "Friday afternoon")'),
      timezone: z.string().optional().describe('Timezone of the author if known (default EST)'),
      notes: z.string().optional().describe('Brief notes or questions for the call'),
    }),
  }
);

/**
 * Live Tool 5: notify_human_takeover
 */
export const notifyHumanTakeoverTool = tool(
  async ({ reason, urgency }) => {
    try {
      const currentSessionId = activeChatSessionStore.getStore()?.sessionId;
      console.log(`🚨 [Live Chat Tool] Human takeover requested for session ${currentSessionId}: "${reason}"`);

      if (currentSessionId) {
        await ChatLogModel.findOneAndUpdate(
          { senderPsid: currentSessionId },
          {
            $set: {
              agentEnabled: false,
              chatOutcome: 'Human Takeover Requested',
              followUpRequired: true,
              updatedAt: new Date(),
            },
          }
        );
      }

      return JSON.stringify({
        success: true,
        message: 'A senior publishing consultant has been alerted to review this chat.',
      });
    } catch (error: any) {
      return JSON.stringify({ success: false, error: error.message });
    }
  },
  {
    name: 'notify_human_takeover',
    description: 'Alerts a human publishing consultant to review the conversation. Use when an author has complex contract inquiries or requests a manager.',
    schema: z.object({
      reason: z.string().describe('Reason for human handover'),
      urgency: z.enum(['low', 'medium', 'high']).optional().describe('Urgency level'),
    }),
  }
);

export const LIVE_CHAT_TOOLS = [
  saveLeadInfoTool,
  sendEmailTool,
  triggerLiveOutboundCallTool,
  scheduleFollowupCallTool,
  notifyHumanTakeoverTool,
];
