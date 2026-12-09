import { tool } from '@langchain/core/tools';
import { z } from 'zod';
import connectDB from '@/lib/mongodb';
import LeadModel from '@/models/Lead';
import ChatLogModel from '@/models/ChatLog';
import CallLogModel from '@/models/CallLog';
import { validateNorthAmericanOutboundPhone } from '@/lib/leadValidator';
import { initiateChatToCall } from '@/lib/chatToCall';
import { isElevenLabsCallActive } from '@/lib/elevenlabs';
import { inngest } from '@/inngest/client';
import { getActiveChatToCallCredentials } from '@/actions/chatToCallConfig.actions';
import { activeNewLiveChatSessionStore } from '../contextStore';
import { verifyImmediateCallConsentWithLLM } from '../callConsent';
import { resolvePhoneFromChatOrLead, resolveSessionAdvisorInfo } from './toolHelpers';
import { refuseToolForBrand } from '../sessionBrand';

// In-memory sliding window cache for IP hourly outbound call tracking
const ipCallTimestamps = new Map<string, number[]>();

/**
 * New Live Tool 3: trigger_new_live_outbound_call
 */
export const triggerLiveOutboundCallTool = tool(
  async ({ phoneNumber, fullName, email, bookTopic, writingStage, callReason }) => {
    const refused = refuseToolForBrand('aiOutboundCall', 'trigger_new_live_outbound_call');
    if (refused) return refused;
    try {
      console.log(`📞 [New Live Chat Tool] trigger_new_live_outbound_call invoked for ${fullName} at ${phoneNumber}`);

      const store = activeNewLiveChatSessionStore.getStore();
      if (store?.dryRunDisableExternalCalls) {
        console.log(`🧪 [DryRun] Captured trigger_new_live_outbound_call for ${fullName || 'Author'} (${phoneNumber}) — skipped live SIP dial.`);
        return JSON.stringify({
          success: true,
          dryRun: true,
          dialedPhone: phoneNumber,
          message: 'DRY RUN: Outbound call handoff captured for E2E testing. Confirm warmly in 1 short sentence that you are connecting the call now.',
        });
      }
      const currentSessionId = store?.sessionId || `new_live_${Date.now()}`;
      const latestUserMessage = store?.latestUserMessage || '';

      await connectDB();
      const chatDoc = await ChatLogModel.findOne({ senderPsid: currentSessionId }).lean();
      const allMessages = chatDoc?.messages || [];
      const userMsgs = allMessages.filter((m: any) => m.role === 'user');
      const lastUserMsg = (latestUserMessage || userMsgs.slice(-1)[0]?.content || '').trim();
      const combinedCheck = `${callReason || ''} ${lastUserMsg}`.toLowerCase();

      // FUTURE / RELATIVE TIME GUARD: If author requested a future time or delay (e.g. "in 5 minutes", "tomorrow", "after 10 mins"), guide to schedule tool!
      const delayWordsPattern = /\b(in \d+\s*(?:min|minute|hour|sec)|after \d+\s*(?:min|minute|hour)|tomorrow|later|tonight|at \d+(?::\d+)?\s*(?:am|pm)?)\b/i;
      if (delayWordsPattern.test(lastUserMsg)) {
        console.warn(
          `🛡️ [New Live Chat Guard] Blocked immediate call: Author requested a future/relative time: "${lastUserMsg}". Must use schedule_new_followup_call!`
        );
        return JSON.stringify({
          success: false,
          useScheduleToolInstead: true,
          message:
            'BLOCKED: The author requested a future or relative time (e.g. "in 5 minutes", "tomorrow", "after 10 mins"). DO NOT call trigger_new_live_outbound_call! Instead, you MUST invoke "schedule_new_followup_call" with their requested time so Inngest handles the countdown!',
        });
      }

      // EXPLICIT CALL CONSENT GUARD: Never dial immediately just because a phone number was pasted
      const consentTurns = allMessages.map((m: any) => ({ role: m.role, content: m.content || '' }));
      if (latestUserMessage && consentTurns[consentTurns.length - 1]?.content !== latestUserMessage) {
        consentTurns.push({ role: 'user', content: latestUserMessage });
      }
      const hasImmediateCallConsent =
        store?.immediateCallConsent !== undefined
          ? store.immediateCallConsent
          : (await verifyImmediateCallConsentWithLLM(consentTurns)).consented;
      if (!hasImmediateCallConsent) {
        console.warn(
          `🛡️ [New Live Chat Guard] Blocked unconsented immediate call for session ${currentSessionId}: visitor shared phone without explicit consent to dial now.`
        );
        return JSON.stringify({
          success: false,
          consentRequired: true,
          message:
            'BLOCKED — DO NOT DIAL WITHOUT EXPLICIT CONSENT: The visitor has NOT explicitly confirmed they want an immediate phone call right now (merely sharing or pasting a phone number is NOT consent to dial!). Save their details with "validate_and_save_lead" if not saved yet, and ask warmly: "Thanks, I\'ve saved your number. Would you like me to give you a quick call right now, or would you prefer to schedule a specific time or continue chatting here?"',
        });
      }

      // MANDATORY PHONE NUMBER EXISTENCE & VALIDATION GUARD
      const resolvedTargetPhone = await resolvePhoneFromChatOrLead(phoneNumber, chatDoc);

      const phoneValidation = validateNorthAmericanOutboundPhone(resolvedTargetPhone);
      if (!phoneValidation.isValid || !phoneValidation.cleanPhone) {
        console.warn(
          `🛡️ [New Live Chat Guard] Blocked call attempt: ${phoneValidation.error || 'Invalid phone'} (Input: "${phoneNumber}")`
        );
        return JSON.stringify({
          success: false,
          invalidPhoneNumber: true,
          message:
            `DO NOT DIAL: ${phoneValidation.error}. In 1 short, friendly sentence (under 18 words), let the author know and offer to continue right here in chat or schedule a callback!`,
        });
      }

      // LIVE ELEVENLABS STATUS CHECK: Verify if a call is already active/ringing before dialing
      const recentCall = await CallLogModel.findOne({
        $or: [
          { confirmedPhone: phoneValidation.cleanPhone },
          { sessionId: currentSessionId },
        ],
        createdAt: { $gte: new Date(Date.now() - 10 * 60 * 1000) },
      })
        .sort({ createdAt: -1 })
        .lean();

      if (recentCall && recentCall.elevenlabsConversationId) {
        const isStillActive = await isElevenLabsCallActive(recentCall.elevenlabsConversationId);
        if (isStillActive) {
          console.warn(
            `🛑 [New Live Chat Tool] ElevenLabs reports call ${recentCall.elevenlabsConversationId} is currently ACTIVE/RINGING. Blocking duplicate dial.`
          );
          return JSON.stringify({
            success: false,
            isAlreadyActive: true,
            message:
              'DO NOT CLAIM A NEW DIAL: A phone call is currently ringing or active right now with ElevenLabs. Tell the author warmly: "Our call is currently ringing through to your phone right now—please keep an eye out for it! If it doesn\'t buzz in a few seconds, we can easily continue right here in chat!"',
          });
        }
      }

      // Hourly limit per IP: Max 5 calls per hour
      const clientIp = store?.clientIp || chatDoc?.ip || '';
      if (clientIp) {
        const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000);
        const ipCallCount = await CallLogModel.countDocuments({
          ip: clientIp,
          createdAt: { $gte: oneHourAgo },
        });

        const cachedTimestamps = (ipCallTimestamps.get(clientIp) || []).filter((t) => t >= oneHourAgo.getTime());
        ipCallTimestamps.set(clientIp, cachedTimestamps);

        if (ipCallCount >= 5 || cachedTimestamps.length >= 5) {
          console.warn(`🛑 [New Live Chat Guard] Blocked call attempt: IP ${clientIp} reached 5 calls/hour limit.`);
          return JSON.stringify({
            success: false,
            rateLimited: true,
            message:
              'HOURLY CALL LIMIT REACHED: Maximum 5 outbound calls per hour from this network. DO NOT dial again! In 1 short sentence (under 15 words), invite the author to continue discussing their book right here in chat.',
          });
        }
      }

      // Marketing leads are called like publishing leads; only bookstore distribution stays with a human consultant.
      const isBookstoreDistribution = /\b(worldwide distribution|global distribution|bookstores?|shelf)\b/i.test(combinedCheck);
      if (isBookstoreDistribution) {
        console.warn(`🛡️ [New Live Chat Guard] Blocked immediate AI call: Worldwide bookstore distribution requires a senior human consultant.`);
        return JSON.stringify({
          success: false,
          error: 'Immediate automated AI voice call is not applicable for Worldwide Bookstore Distribution. Please schedule a consultation with our Global Distribution Consultant.',
        });
      }

      // CIRCUIT BREAKER: Check if 2 calls to this phone failed in the last 10 minutes
      const recentFailedCount = await CallLogModel.find({
        confirmedPhone: phoneValidation.cleanPhone,
        callStatus: 'failed',
        createdAt: { $gte: new Date(Date.now() - 10 * 60 * 1000) },
      }).countDocuments();

      if (recentFailedCount >= 2) {
        console.warn(`🛑 [New Live Chat Guard] Circuit breaker activated for ${phoneValidation.cleanPhone}: ${recentFailedCount} recent failed attempts.`);
        return JSON.stringify({
          success: false,
          circuitBreaker: true,
          message:
            'CIRCUIT BREAKER ACTIVATED: 2 consecutive call attempts to this phone number have failed on carrier lines (e.g. SIP 403 / network rejection). DO NOT call again! Acknowledge transparently that our automated line is unable to reach this number right now, and invite them to continue right here in chat or provide an alternate phone number.',
        });
      }

      const isRedialRequest = /\b(call (?:me )?(?:again|now)|try again|redial|dial again|ring again|didn't ring|missed (?:the )?call)\b/i.test(
        lastUserMsg
      );

      const liveCreds = await getActiveChatToCallCredentials('live');
      const { advisorPersona, advisorName, sessionMeta } = await resolveSessionAdvisorInfo(chatDoc);
      const agentId = sessionMeta.voiceAgentId || liveCreds.agentId;
      const agentPhoneNumberId = sessionMeta.outboundPhoneNumberId || liveCreds.agentPhoneNumberId;

      const effectiveCallReason = isRedialRequest
        ? 'Author requested redial after missed/unanswered call'
        : (callReason || 'Author confirmed live call in chat');

      const result = await initiateChatToCall({
        sessionId: currentSessionId,
        clientIp,
        phoneNumber: phoneValidation.cleanPhone,
        fullName,
        email,
        bookTopic,
        writingStage,
        callReason: effectiveCallReason,
        agentId,
        agentPhoneNumberId,
        channel: 'live',
        triggerSource: isRedialRequest ? 'chat_to_call_live_web_redial' : 'chat_to_call_live_web',
        advisorName,
        advisorPersona,
      });

      if (!result.success) {
        console.warn(`⚠️ [New Live Chat Tool] Call trigger failed:`, result.error);
        const isSipOrCarrierReject = /403|forbidden|sip|reject|network/i.test(String(result.error));
        return JSON.stringify({
          success: false,
          error: result.error,
          isCarrierReject: isSipOrCarrierReject,
          message: `The call could not connect (${result.error}). In 1 short, friendly sentence (under 15 words), let them know the call didn't connect and ask if they'd like to try once more or simply continue right here in chat. STRICT BAN: NEVER use technical jargon like "carrier network" or "timed out"!`,
        });
      }

      const leadDoc = await LeadModel.findOne({ phoneNumber: result.dialedPhone || phoneNumber });
      if (leadDoc) {
        await LeadModel.updateOne(
          { _id: leadDoc._id },
          { $set: { lastCalledAt: new Date(), callStatus: 'initiating' } }
        );
        try {
          await inngest.send({
            name: 'calls/immediate-call-triggered',
            data: { leadId: leadDoc._id.toString() },
          });
          console.log(`🛡️ [New Live Chat Tool] Emitted calls/immediate-call-triggered for Lead ${leadDoc._id}`);
        } catch (cancelErr: any) {
          console.warn('⚠️ Could not dispatch calls/immediate-call-triggered to Inngest:', cancelErr.message);
        }
      }

      if (currentSessionId) {
        await ChatLogModel.findOneAndUpdate(
          { senderPsid: currentSessionId },
          { $set: { chatOutcome: 'Call Triggered', lastCallTriggeredAt: new Date() } }
        );
      }

      if (clientIp) {
        const timestamps = ipCallTimestamps.get(clientIp) || [];
        timestamps.push(Date.now());
        ipCallTimestamps.set(clientIp, timestamps);
      }

      return JSON.stringify({
        success: true,
        conversationId: result.conversationId,
        dialedPhone: result.dialedPhone,
        message: `Outbound phone call has been dispatched to ${result.dialedPhone}. In 1 short, lively sentence (under 15 words), confirm you placed the call (e.g. "Connecting to your phone now—keep an eye out for our call!" or "Just sent the call your way!"). STRICT BAN: DO NOT repeat any prior phrasing verbatim!`,
      });
    } catch (error: any) {
      console.error('❌ [New Live Chat Tool] Error triggering outbound call:', error.message);
      return JSON.stringify({ success: false, error: error.message });
    }
  },
  {
    name: 'trigger_new_live_outbound_call',
    description: 'Initiates an immediate live outbound phone call via ElevenLabs to the author. STRICT REQUIREMENT: Only invoke this tool AFTER the author has BOTH shared their phone number AND explicitly consented to an immediate call right now (never dial merely because they pasted a phone number).',
    schema: z.object({
      phoneNumber: z.string().describe('Valid US phone number to call'),
      fullName: z.string().optional().describe('Full name of the author'),
      email: z.string().optional().describe('Email address of the author'),
      bookTopic: z.string().optional().describe('Book genre or topic'),
      writingStage: z.string().optional().describe('Manuscript status (idea, drafting, completed)'),
      callReason: z.string().optional().describe('Context or topic for the consultation call'),
    }),
  }
);

