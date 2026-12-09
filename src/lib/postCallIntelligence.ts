import { createGeminiModel, getGeminiApiKey } from '@/lib/ai/gemini';
import { z } from 'zod';
import connectDB from '@/lib/mongodb';
import LeadModel, { LeadEmailScenario } from '@/models/Lead';
import { inngest } from '@/inngest/client';
import { createSystemNotification } from '@/lib/notifications';
import { scheduleFailedCallAutoRetry } from '@/lib/callRetryScheduler';

export const PostCallIntelligenceSchema = z.object({
  disposition: z
    .enum([
      'accidental_drop',
      'client_hung_up',
      'client_will_call_back',
      'agent_callback_requested',
      'completed_positive',
      'not_interested',
      'voicemail_or_unanswered',
    ])
    .describe(
      "Precise call disposition: 'accidental_drop' if line disconnected mid-thought/silence; 'client_will_call_back' if caller said THEY will call us back; 'agent_callback_requested' ONLY if caller explicitly asked US to call back; 'client_hung_up' if caller hung up mid-conversation without scheduling; 'completed_positive' if consultation concluded naturally; 'not_interested' if declined/wrong number; 'voicemail_or_unanswered' if voicemail/unanswered."
    ),
  recommendManualRedial: z
    .boolean()
    .describe('True ONLY if human operator should review for manual redial; never true if not_interested.'),
  explicitCallbackTime: z
    .string()
    .nullable()
    .describe("ONLY populate if disposition is 'agent_callback_requested' AND caller asked us to call at a time."),
  extractedAuthorName: z.string().nullable().describe('Caller real name if stated in transcript, else null.'),
  extractedBookTopic: z.string().nullable().describe('Book title/genre/topic shared by caller, else null.'),
  extractedWritingStage: z.string().nullable().describe('Manuscript writing stage shared by caller, else null.'),
  extractedEmail: z.string().nullable().describe('Valid email stated or confirmed by caller, else null.'),
  humanOperatorNote: z
    .string()
    .describe('Concise 1-2 sentence intelligence brief for the human team explaining how the call went and what to do next.'),
  recommendedNextAction: z
    .enum([
      'schedule_callback',
      'send_plans_email',
      'send_general_followup',
      'flag_warm_for_closing',
      'await_client_callback',
      'retry_in_3h',
      'mark_not_interested',
    ])
    .describe(
      "Best automated next CRM action: 'send_plans_email' if caller asked for publishing plans/pricing/roadmap/proposal via email; 'schedule_callback' if caller requested a callback time; 'flag_warm_for_closing' if caller is eager/ready to move forward or asked to proceed/sign up; 'await_client_callback' if caller insisted THEY will call us; 'retry_in_3h' if audio cut off/dropped/unanswered/voicemail; 'mark_not_interested' if declined; 'send_general_followup' for normal warm follow-up."
    ),
  emailScenario: z
    .enum(['plans_roadmap', 'call_scheduled', 'general', 'call_not_scheduled', 'unreachable_phone'])
    .describe('Best context email scenario matching what happened on the call.'),
  includePrices: z
    .boolean()
    .describe('True if pricing/packages were discussed or requested; false if author asked for plan details without prices or price-shy.'),
  selectedPlan: z
    .enum(['all', 'kickstarter', 'nationwide', 'global'])
    .describe('Which publishing plan the caller showed primary interest in (default "all").'),
  customEmailInstruction: z
    .string()
    .nullable()
    .describe('Specific tailoring instruction for the follow-up email based on promises/questions in the call transcript, or null.'),
  isWarmHighIntent: z
    .boolean()
    .describe('True if the author is strongly interested, ready to publish, or wants a proposal/contract soon.'),
  nextActionSummary: z
    .string()
    .describe('1 short sentence describing why Gemini selected this next action (shown in admin notifications).'),
});

export type PostCallIntelligenceResult = z.infer<typeof PostCallIntelligenceSchema>;

export async function analyzeCallTranscriptIntelligence(params: {
  transcriptText: string;
  summaryText: string;
  durationSecs: number;
  disconnectionReason: string;
  elevenLabsOutcome: string | null;
  lastCompletedStage: string | null;
}): Promise<PostCallIntelligenceResult | null> {
  const apiKey = getGeminiApiKey();
  if (!apiKey) return null;

  try {
    const model = createGeminiModel({
      apiKey,
      temperature: 0,
    }).withStructuredOutput(PostCallIntelligenceSchema);

    const prompt = `You are a senior call-intelligence analyst and CRM orchestrator for Marketing & Publishing House LLC.
Analyze the phone call metadata and transcript below, determine the exact disposition, extract lead details, and select the smartest autonomous next CRM action.

CALL METADATA:
- Duration: ${params.durationSecs} seconds
- Telephony Disconnection Reason: ${params.disconnectionReason || 'unknown'}
- ElevenLabs Preliminary Outcome: ${params.elevenLabsOutcome || 'unknown'}
- Last Completed Stage: ${params.lastCompletedStage || 'unknown'}
- Summary: ${params.summaryText || 'none'}

TRANSCRIPT:
${params.transcriptText || '(No transcript turns recorded)'}

CRITICAL DECISION RULES:
1. If caller said "I will call you back", disposition = "client_will_call_back", recommendedNextAction = "await_client_callback", explicitCallbackTime = null.
2. Only set disposition = "agent_callback_requested" and recommendedNextAction = "schedule_callback" when caller explicitly asked US (Alex/Emma) to call them back at a specific time.
3. If caller asked to send publishing plans, packages, pricing, roadmap, or brochure by email -> recommendedNextAction = "send_plans_email", emailScenario = "plans_roadmap".
4. If caller is excited, asked how to start, or ready to buy/sign contract -> recommendedNextAction = "flag_warm_for_closing", isWarmHighIntent = true.
5. If call cut off abruptly, had silence/carrier recording only, or reached voicemail -> recommendedNextAction = "retry_in_3h", emailScenario = "unreachable_phone".
6. If caller clearly declined or wrong number -> disposition = "not_interested", recommendedNextAction = "mark_not_interested".
7. Never invent author names, book topics, or emails not actually confirmed by the caller.`;

    return await model.invoke(prompt);
  } catch (err: any) {
    console.warn('⚠️ [PostCallIntelligence] Gemini analysis skipped:', err?.message || err);
    return null;
  }
}

/**
 * Executes the intelligent next CRM action recommended by Gemini after a connected call completes,
 * and records an internal CRM notification describing what action was performed.
 */
export async function executeIntelligentPostCallNextAction(params: {
  leadId: string;
  authorName: string;
  phoneNumber: string;
  callLogId?: string;
  conversationId?: string;
  durationSecs: number;
  isLiveLead: boolean;
  intelligence: PostCallIntelligenceResult | null;
  simulateOnly?: boolean;
}): Promise<{ actionTaken: string; emailPrepared: boolean }> {
  const { leadId, authorName, phoneNumber, callLogId, conversationId, isLiveLead, intelligence, simulateOnly } = params;

  if (!intelligence) {
    return { actionTaken: 'default_post_call_followup', emailPrepared: false };
  }

  await connectDB();

  const { recommendedNextAction, humanOperatorNote, nextActionSummary, isWarmHighIntent } = intelligence;

  // Always log warm closing / human operator intelligence note when meaningful
  if (isWarmHighIntent || recommendedNextAction === 'flag_warm_for_closing') {
    await LeadModel.updateOne(
      { _id: leadId },
      {
        $push: {
          humanNotes: {
            content: `[AI Post-Call Intelligence]: ${humanOperatorNote}`,
            authorName: 'AI Intelligence',
            createdAt: new Date(),
          },
          agentNotes: {
            content: `Warm Lead Call Insight: ${humanOperatorNote}`,
            authorName: 'AI Intelligence',
            createdAt: new Date(),
          },
        },
      }
    ).catch(() => null);
  }

  // Case 1: Not interested — stop automated outreach
  if (recommendedNextAction === 'mark_not_interested' || intelligence.disposition === 'not_interested') {
    await LeadModel.updateOne(
      { _id: leadId },
      {
        $set: {
          status: 'not_interested',
          lastCallOutcome: 'not_interested',
          followUpStatus: 'cancelled',
        },
        $unset: { preferredCallbackTime: '', callDelayMinutes: '', activeScheduleToken: '' },
      }
    ).catch(() => null);

    if (!simulateOnly) {
      await inngest
        .send({ name: 'calls/cancel-scheduled', data: { leadId } })
        .catch(() => null);
    }

    await createSystemNotification({
      type: 'ai_next_action',
      severity: 'info',
      title: `AI Marked Not Interested — ${authorName}`,
      message: `${nextActionSummary} Future retries and outreach emails have been cancelled.`,
      leadId,
      callLogId,
      linkUrl: `/leads/${leadId}`,
      metadata: { phoneNumber, action: recommendedNextAction, disposition: intelligence.disposition },
      dedupeKey: callLogId ? `ai_action_${callLogId}` : undefined,
    });

    return { actionTaken: 'mark_not_interested', emailPrepared: false };
  }

  // Case 2: Accidental drop / carrier screening / unreachable despite connected webhook
  if (recommendedNextAction === 'retry_in_3h') {
    const retryRes = await scheduleFailedCallAutoRetry({
      leadId,
      callLogId,
      failureReason: intelligence.humanOperatorNote || 'Call dropped / unreachable audio',
      isLiveChannel: isLiveLead,
      triggerSource: 'post_call_ai_3h_retry',
      skipInngestDispatch: Boolean(simulateOnly),
    });

    const { generateLeadContextEmailDraft } = await import('@/services/chat/chatFollowUpEmail.service');
    await generateLeadContextEmailDraft(leadId, {
      mode: 'unreachable_phone',
      triggerSource: 'post_call_trigger',
      autoDispatchIfAllowed: !simulateOnly,
      callLogId,
      conversationId,
      customInstruction: intelligence.customEmailInstruction || undefined,
    }).catch(() => null);

    await createSystemNotification({
      type: 'ai_next_action',
      severity: 'warning',
      title: `AI Triggered 3h Retry & Email — ${authorName}`,
      message: `${nextActionSummary}${retryRes.humanSummary ? ` Next attempt queued for ${retryRes.humanSummary}.` : ''}`,
      leadId,
      callLogId,
      linkUrl: `/leads/${leadId}`,
      metadata: { phoneNumber, action: recommendedNextAction, retrySummary: retryRes.humanSummary },
      dedupeKey: callLogId ? `ai_action_${callLogId}` : undefined,
    });

    return { actionTaken: 'retry_in_3h', emailPrepared: true };
  }

  // Case 3: Callback already handled by post-call scheduler (just emit AI action notification + tailored email)
  if (recommendedNextAction === 'schedule_callback') {
    const { generateLeadContextEmailDraft } = await import('@/services/chat/chatFollowUpEmail.service');
    await generateLeadContextEmailDraft(leadId, {
      mode: 'call_scheduled',
      triggerSource: 'post_call_trigger',
      autoDispatchIfAllowed: !simulateOnly,
      callLogId,
      conversationId,
      customInstruction: intelligence.customEmailInstruction || undefined,
    }).catch(() => null);

    await createSystemNotification({
      type: 'ai_next_action',
      severity: 'success',
      title: `AI Scheduled Callback & Prepared Email — ${authorName}`,
      message: nextActionSummary || `Scheduled requested callback and prepared confirmation email.`,
      leadId,
      callLogId,
      linkUrl: `/leads/${leadId}`,
      metadata: {
        phoneNumber,
        action: recommendedNextAction,
        explicitCallbackTime: intelligence.explicitCallbackTime,
      },
      dedupeKey: callLogId ? `ai_action_${callLogId}` : undefined,
    });

    return { actionTaken: 'schedule_callback', emailPrepared: true };
  }

  // Case 4: Plans / Roadmap Email, Warm Closing Handoff, Await Client Callback, or General Follow-Up
  const targetEmailMode: LeadEmailScenario =
    recommendedNextAction === 'send_plans_email'
      ? 'plans_roadmap'
      : intelligence.emailScenario || 'general';

  const { generateLeadContextEmailDraft } = await import('@/services/chat/chatFollowUpEmail.service');
  const draftRes = await generateLeadContextEmailDraft(leadId, {
    mode: targetEmailMode,
    includePrices: intelligence.includePrices,
    selectedPlan: intelligence.selectedPlan,
    customInstruction: intelligence.customEmailInstruction || undefined,
    triggerSource: 'post_call_trigger',
    autoDispatchIfAllowed: !simulateOnly,
    callLogId,
    conversationId,
  }).catch(() => null);

  const actionTitle =
    recommendedNextAction === 'flag_warm_for_closing'
      ? `🔥 AI Flagged Warm Lead Ready — ${authorName}`
      : recommendedNextAction === 'send_plans_email'
        ? `AI Prepared Plans & Roadmap Email — ${authorName}`
        : recommendedNextAction === 'await_client_callback'
          ? `AI Set Awaiting Client Callback — ${authorName}`
          : `AI Executed Post-Call Follow-Up — ${authorName}`;

  await createSystemNotification({
    type: 'ai_next_action',
    severity: isWarmHighIntent || recommendedNextAction === 'flag_warm_for_closing' ? 'success' : 'info',
    title: actionTitle,
    message: `${nextActionSummary}${draftRes?.autoSent ? ' (Follow-up email auto-sent.)' : draftRes?.success ? ' (Tailored email draft ready for review.)' : ''}`,
    leadId,
    callLogId,
    linkUrl: `/leads/${leadId}`,
    metadata: {
      phoneNumber,
      action: recommendedNextAction,
      emailScenario: targetEmailMode,
      selectedPlan: intelligence.selectedPlan,
      includePrices: intelligence.includePrices,
      isWarmHighIntent,
    },
    dedupeKey: callLogId ? `ai_action_${callLogId}` : undefined,
  });

  return {
    actionTaken: recommendedNextAction,
    emailPrepared: Boolean(draftRes?.success),
  };
}

