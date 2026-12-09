import { tool } from '@langchain/core/tools';
import { z } from 'zod';
import connectDB from '@/lib/mongodb';
import LeadModel from '@/models/Lead';
import ChatLogModel from '@/models/ChatLog';
import { validateLeadContact, validatePhone } from '@/lib/leadValidator';
import { initiateChatToCall } from '@/lib/chatToCall';
import { activeChatSessionStore } from './contextStore';
import { inngest } from '@/inngest/client';
import { parseScheduleRequest } from '@/lib/dateParser';
import { getActiveChatToCallCredentials } from '@/actions/chatToCallConfig.actions';
import { sendProposalEmailDirect } from '@/lib/sendProposalEmail';

/**
 * Tool 1: validate_and_save_lead
 * Validates and records lead contact information in MongoDB.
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
        console.warn(`⚠️ [Chat-to-Call Tool] Validation failed:`, validation.errors);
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

      let resolvedPreferredTimeIso: string | undefined = undefined;
      if (preferredContactTime) {
        try {
          const parsedSchedule = await parseScheduleRequest(preferredContactTime, validation.cleanPhone);
          if (parsedSchedule?.scheduledIso) {
            resolvedPreferredTimeIso = parsedSchedule.scheduledIso;
          } else {
            resolvedPreferredTimeIso = preferredContactTime;
          }
        } catch (parseErr: any) {
          console.warn('⚠️ [SMM Chat Tool] Failed to parse preferred contact time:', parseErr.message);
          resolvedPreferredTimeIso = preferredContactTime;
        }
      }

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
            context: callReason || 'Captured during chat conversation',
            ...(resolvedPreferredTimeIso ? { preferredCallbackTime: resolvedPreferredTimeIso } : {}),
            status: 'new',
            leadSource: 'Chat-to-Call Agent',
          },
        },
        { upsert: true, new: true, setDefaultsOnInsert: true }
      );

      console.log(`✅ [Chat-to-Call Tool] Lead successfully saved/updated: ${updatedLead._id}`);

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
      console.error('❌ [Chat-to-Call Tool] Error saving lead info:', error.message);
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
      bookTopic: z.string().optional().describe('Genre, title, or topic of their book'),
      writingStage: z.string().optional().describe('Stage of writing (idea, drafting, completed manuscript)'),
      callReason: z.string().optional().describe('Reason for contacting or key publishing question'),
      preferredContactTime: z.string().optional().describe('Preferred day, time, or delay to call (e.g. "after 5 minutes", "tomorrow at 2 PM")'),
    }),
  }
);

/**
 * Tool 2: send_email_proposal
 * Strictly passive email tool (only if author demands email proposals).
 */
export const sendEmailTool = tool(
  async ({ emailAddress, authorName }) => {
    try {
      console.log(`📧 [Chat-to-Call Tool] send_email_proposal invoked for: ${emailAddress}`);

      const store = activeChatSessionStore.getStore();
      const channel = store?.channel || (store?.platform === 'messenger' ? 'smm' : 'live');
      const isLive = channel === 'live';

      const result = await sendProposalEmailDirect({
        to: emailAddress,
        name: authorName || 'Author',
        price_visible: true,
        prices: isLive
          ? {
              kickstarter: '$699',
              nationwide: '$999',
              global: '$1,799',
            }
          : {
              kickstarter: '$199',
              nationwide: '$399',
              global: '$599',
            },
      });

      if (result.success) {
        return JSON.stringify({
          success: true,
          message: isLive
            ? `The publishing proposal has been sent to ${emailAddress} with updated publishing plans ($699, $999, $1,799).`
            : `The publishing proposal has been sent to ${emailAddress} with updated publishing plans ($199, $399, $599).`,
        });
      } else {
        return JSON.stringify({
          success: false,
          error: result.message || 'Failed to send email proposal',
        });
      }
    } catch (error: any) {
      console.error('❌ [Chat-to-Call Tool] Error sending email:', error.message);
      return JSON.stringify({ success: false, error: error.message });
    }
  },
  {
    name: 'send_email_proposal',
    description: 'STRICTLY PASSIVE TOOL: Sends the publishing proposal and plans via email to the author. You must NEVER suggest, ask, or offer to email plans. MUST ONLY be called if the author explicitly commands you to email them.',
    schema: z.object({
      emailAddress: z.string().describe('The destination email address to send the proposal to'),
      authorName: z.string().optional().describe('First or full name of the author'),
    }),
  }
);

/**
 * Tool 3: trigger_live_outbound_call
 * Autonomous AI tool that triggers an immediate live outbound phone call via ElevenLabs.
 * NO BUTTONS OR UI CLICKS ARE INVOLVED.
 */
export const triggerLiveOutboundCallTool = tool(
  async ({ phoneNumber, fullName, email, bookTopic, writingStage, callReason }) => {
    try {
      console.log(`📞 [Chat-to-Call Tool] trigger_live_outbound_call invoked for ${fullName} at ${phoneNumber}`);

      const store = activeChatSessionStore.getStore();
      const channel = store?.channel || (store?.platform === 'messenger' ? 'smm' : 'live');
      const currentSessionId = store?.sessionId || `chat_to_call_${Date.now()}`;

      // Safety Guard: Block accidental immediate dialing if user requested delay or future time
      await connectDB();
      const chatDoc = await ChatLogModel.findOne({ senderPsid: currentSessionId }).lean();
      const lastUserMsg = chatDoc?.messages?.filter((m: any) => m.role === 'user').slice(-1)[0]?.content || '';
      const combinedCheckText = `${callReason || ''} ${lastUserMsg}`.toLowerCase();

      const delayWordsPattern = /\b(after|later|tomorrow|not now|in \d+|minute|min|hour|schedule|pm|am)\b/i;
      if (delayWordsPattern.test(combinedCheckText)) {
        console.warn(`🛡️ [Chat-to-Call Guard] Blocked trigger_live_outbound_call: delay/schedule keywords detected in "${combinedCheckText}"`);
        return JSON.stringify({
          success: false,
          error: "Immediate call blocked: Author requested a delay or scheduled time. Do NOT place an immediate call. You MUST call schedule_followup_call instead.",
          message: "Immediate call was cancelled because author requested a future time or delay. Please invoke schedule_followup_call.",
        });
      }

      const { agentId, agentPhoneNumberId } = await getActiveChatToCallCredentials(channel);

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
        channel,
        triggerSource: channel === 'live' ? 'chat_to_call_live_web' : 'chat_to_call_agent_autonomous',
      });

      if (!result.success) {
        console.warn(`⚠️ [Chat-to-Call Tool] Call trigger failed:`, result.error);
        return JSON.stringify({
          success: false,
          error: result.error,
          message: `The call could not connect right now: ${result.error}. Apologize calmly and offer fallback: "I apologize, it looks like the call couldn't connect right now. Would you prefer I try calling you again, or would you like to schedule a specific time that works best for you?"`,
        });
      }

      // Mark call triggered in active chat log
      if (currentSessionId) {
        await ChatLogModel.findOneAndUpdate(
          { senderPsid: currentSessionId },
          { $set: { chatOutcome: 'Call Triggered' } }
        );
      }

      return JSON.stringify({
        success: true,
        conversationId: result.conversationId,
        dialedPhone: result.dialedPhone,
        message: `Outbound phone call successfully initiated to ${result.dialedPhone}. Message the author ONLY: "Okay, calling you right now!" (Strictly this message only, do NOT add any additional details, phone numbers, or ringing timeframes).`,
      });
    } catch (error: any) {
      console.error('❌ [Chat-to-Call Tool] Error triggering outbound call:', error.message);
      return JSON.stringify({
        success: false,
        error: error.message,
        message: `The call could not connect right now. Apologize calmly and say: "I apologize, it looks like the call couldn't connect right now. Would you prefer I try calling you again, or would you like to schedule a specific time that works best for you?"`,
      });
    }
  },
  {
    name: 'trigger_live_outbound_call',
    description: 'Autonomous tool that initiates an immediate live outbound phone call from Emma via ElevenLabs to the author. ONLY call this tool after contact details (valid phone number required; email optional) have been saved AND the author has confirmed they want to be called right now (e.g. answered "yes" to "Can I call you right now?"). NEVER call this tool if the author requested a scheduled call or future time (e.g. "call me after 5 minutes", "tomorrow").',
    schema: z.object({
      phoneNumber: z.string().describe('Valid US phone number to call (e.g. +1 404-555-0199 or 4045550199)'),
      fullName: z.string().optional().describe('Full name or first name of the author'),
      email: z.string().optional().describe('Email address of the author if known (optional)'),
      bookTopic: z.string().optional().describe('Genre, title, or topic of their book'),
      writingStage: z.string().optional().describe('Current status of the book (idea, drafting, completed manuscript)'),
      callReason: z.string().optional().describe('Key question or publishing topic to discuss on the call'),
    }),
  }
);

/**
 * Tool 4: schedule_followup_call
 * Autonomous AI tool that schedules a follow-up phone call via Inngest (e.g. "tomorrow at 3 PM", "after 10 minutes", "tomorrow").
 * When the scheduled time arrives, Inngest triggers the ElevenLabs voice call with complete chat history.
 */
export const scheduleFollowupCallTool = tool(
  async ({ phoneNumber, email, fullName, userRequestedTime, timeZone, bookTopic, writingStage, callReason }) => {
    try {
      console.log(`📅 [Chat-to-Call Tool] schedule_followup_call invoked for ${fullName} at ${phoneNumber} (${userRequestedTime})`);

      const currentSessionId = activeChatSessionStore.getStore()?.sessionId || `chat_to_call_${Date.now()}`;

      // 1. Validate contact info
      const validation = await validateLeadContact({
        name: fullName || 'Author',
        email: email,
        phone: phoneNumber,
      });

      if (!validation.isValid) {
        return JSON.stringify({
          success: false,
          errors: validation.errors,
          message: `The contact information provided is incomplete or invalid: ${validation.errors.join(' ')} Please ask the author politely to correct these specific items.`,
        });
      }

      await connectDB();

      // 2. Parse human schedule request using LLM + server time anchor & area code fallback
      const parsed = await parseScheduleRequest(
        userRequestedTime,
        validation.cleanPhone,
        timeZone
      );

      const names = (fullName || 'Author').trim().split(' ');
      const firstName = names[0] || 'Author';
      const lastName = names.slice(1).join(' ') || '';

      // 3. Upsert Lead in MongoDB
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
            context: callReason || `Scheduled follow-up: ${parsed.humanSummary}`,
            preferredCallbackTime: parsed.scheduledIso || parsed.humanSummary,
            followUpNotes: parsed.humanSummary,
            callType: 'auto',
            callDelayMinutes: parsed.delayMinutes || undefined,
            status: 'scheduled',
            callStatus: 'scheduled',
            leadSource: 'Chat-to-Call Scheduled Agent',
          },
        },
        { upsert: true, new: true, setDefaultsOnInsert: true }
      );

      // 4. Link active ChatLog
      await ChatLogModel.findOneAndUpdate(
        { senderPsid: currentSessionId },
        {
          $set: {
            leadId: updatedLead._id,
            chatOutcome: 'Call Scheduled',
          },
        }
      );

      // 5. Send event to local Inngest server (cancelling any prior schedule first)
      const store = activeChatSessionStore.getStore();
      const channel = store?.channel || (store?.platform === 'messenger' ? 'smm' : 'live');
      const { agentId, agentPhoneNumberId } = await getActiveChatToCallCredentials(channel);

      try {
        await inngest.send({
          name: 'calls/cancel-scheduled',
          data: { leadId: updatedLead._id.toString() },
        });
      } catch (cErr) {
        console.warn('Non-fatal inngest cancel error:', cErr);
      }

      await inngest.send({
        name: 'calls/schedule-chat-followup',
        data: {
          leadId: updatedLead._id.toString(),
          sessionId: currentSessionId,
          scheduledFor: parsed.scheduledIso,
          delayMinutes: parsed.delayMinutes,
          userRequestedTime: parsed.humanSummary,
          agentId,
          agentPhoneNumberId,
          channel,
        },
      });

      console.log(`✅ [Chat-to-Call Tool] Follow-up call scheduled via Inngest for: ${parsed.humanSummary}`);

      return JSON.stringify({
        success: true,
        scheduledTime: parsed.humanSummary,
        cleanPhone: validation.cleanPhone,
        message: `Call scheduled for ${parsed.humanSummary} at ${validation.cleanPhone}. Let the author know warmly that their call is set, or if they were updating their phone number or time, simply confirm the update briefly without repeating the full pitch.`,
      });
    } catch (error: any) {
      console.error('❌ [Chat-to-Call Tool] Error scheduling follow-up call:', error.message);
      return JSON.stringify({ success: false, error: error.message });
    }
  },
  {
    name: 'schedule_followup_call',
    description: 'Autonomous tool that schedules a future phone call via Inngest (e.g. "tomorrow at 3 PM EST", "after 10 minutes", "tomorrow", "in 2 hours"). MUST be called whenever the author requests a delay or future appointment. Phone number is required; email is optional. DO NOT call trigger_live_outbound_call for future times.',
    schema: z.object({
      phoneNumber: z.string().describe('Valid US phone number of the author (required)'),
      email: z.string().optional().describe('Email address of the author if known (optional)'),
      fullName: z.string().optional().describe('Author name if known'),
      userRequestedTime: z.string().describe('The user requested time or delay (e.g. "tomorrow at 3 PM EST", "after 10 minutes", "tomorrow", "in an hour")'),
      timeZone: z.string().optional().describe('Time zone if known (e.g. EST, CST, PST)'),
      bookTopic: z.string().optional().describe('Book genre or topic'),
      writingStage: z.string().optional().describe('Current writing stage'),
      callReason: z.string().optional().describe('Reason or notes for the call'),
    }),
  }
);

export const CHAT_TO_CALL_TOOLS = [
  saveLeadInfoTool,
  sendEmailTool,
  triggerLiveOutboundCallTool,
  scheduleFollowupCallTool,
];
export const SMM_CHAT_TOOLS = CHAT_TO_CALL_TOOLS;
export const triggerSmmOutboundCallTool = triggerLiveOutboundCallTool;

