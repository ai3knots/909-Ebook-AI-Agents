import Lead from "@/models/Lead";
import CallLog from "@/models/CallLog";
import { getActiveChatToCallCredentials } from "@/actions/chatToCallConfig.actions";
import { updateFollowUpHistoryEntry } from "@/lib/followUpHistory";
import { LIVE_CHAT_ADVISOR, resolveLiveChatAdvisorName } from "@/lib/liveChatAdvisorConfig";

export function getChannelPricingVars(isLive: boolean) {
  return {
    kickstarter_price: isLive ? "$699" : "$199",
    nationwide_price: isLive ? "$999" : "$399",
    global_price: isLive ? "$1,799" : "$599",
    ballpark_min: isLive ? "$399" : "$199",
    ballpark_pricing: isLive
      ? "Flexible publishing plans begin from $399 and range up to $2,999 depending on the level of services and scope needed."
      : "Flexible publishing plans begin from $199 and go up as per your need.",
  };
}

export async function resolveCallAdvisorName(isLive: boolean): Promise<string> {
  if (!isLive) return "Emma";
  try {
    const { getNewLiveChatRuntimeConfig } = await import("@/actions/newLiveChatHub.actions");
    const runtimeConfig = await getNewLiveChatRuntimeConfig();
    return resolveLiveChatAdvisorName(runtimeConfig?.advisorName);
  } catch {
    return LIVE_CHAT_ADVISOR.name;
  }
}

export async function resolveCallCredentials(
  isLive: boolean,
  agentId?: string,
  agentPhoneNumberId?: string
): Promise<{ targetAgentId: string; targetPhoneId: string }> {
  if (agentId && agentPhoneNumberId) {
    return { targetAgentId: agentId, targetPhoneId: agentPhoneNumberId };
  }
  const activeCreds = await getActiveChatToCallCredentials(isLive ? "live" : "smm");
  return {
    targetAgentId: agentId || activeCreds.agentId,
    targetPhoneId: agentPhoneNumberId || activeCreds.agentPhoneNumberId,
  };
}

export async function recordInngestDialSuccess(params: {
  lead: any;
  callLogId: string;
  conversationId: string;
  authorLabel: string;
  isScheduled?: boolean;
  scheduleToken?: string;
  runId?: string;
  triggerSource?: string;
  executedAt?: Date;
}) {
  const { lead, callLogId, conversationId, authorLabel, isScheduled, scheduleToken, runId, triggerSource, executedAt } = params;

  await Promise.all([
    CallLog.updateOne(
      { _id: callLogId },
      { elevenlabsConversationId: conversationId, callStatus: "in_progress" }
    ),
    Lead.updateOne(
      { _id: lead._id },
      {
        elevenlabsConversationId: conversationId,
        callStatus: "in_progress",
        ...(isScheduled ? { followUpStatus: "dialing" } : {}),
        callErrorReason: null,
      }
    ),
  ]);

  if (isScheduled) {
    await updateFollowUpHistoryEntry({
      leadId: lead._id.toString(),
      scheduleToken,
      inngestRunId: runId,
      status: "dialing",
      callLogId,
      conversationId,
      outcomeSummary: `Dialing via ElevenLabs (Conversation ${conversationId})`,
      executedAt: executedAt || new Date(),
    });
  }

  try {
    const { createSystemNotification } = await import("@/lib/notifications");
    await createSystemNotification({
      type: "call_started",
      severity: "info",
      title: `${isScheduled ? "Scheduled Call" : "Outbound Call"} Dialing — ${authorLabel}`,
      message: isScheduled
        ? `Automated scheduled call to ${lead.phoneNumber} is now dialing.`
        : `ElevenLabs agent calling ${lead.phoneNumber}.`,
      leadId: lead._id.toString(),
      callLogId,
      ...(scheduleToken ? { scheduleToken } : {}),
      linkUrl: `/leads/${lead._id}`,
      metadata: {
        phoneNumber: lead.phoneNumber,
        conversationId,
        ...(triggerSource ? { triggerSource } : {}),
      },
      dedupeKey: `call_start_${callLogId}`,
    });
  } catch {
    // Non-blocking notification
  }
}

export async function recordInngestDialFailure(params: {
  lead: any;
  callLogId: string;
  authorLabel: string;
  errorMsg: string;
  response: any;
  isLive: boolean;
  isScheduled?: boolean;
  scheduleToken?: string;
  runId?: string;
  executedAt?: Date;
}) {
  const { lead, callLogId, authorLabel, errorMsg, response, isLive, isScheduled, scheduleToken, runId, executedAt } = params;
  const diag = response?.diagnosis;
  const summaryPrefix = isScheduled ? "Scheduled follow-up call failed" : "Outbound call attempt failed";

  await Promise.all([
    CallLog.updateOne(
      { _id: callLogId },
      {
        callStatus: "failed",
        callOutcome: "failed",
        callErrorReason: errorMsg,
        sipCode: diag?.sipCode ?? response?.sipCode ?? undefined,
        dialDurationMs: response?.dialDurationMs ?? undefined,
        failureCategory: diag?.category ?? undefined,
        failureVerdict: diag?.verdict ?? undefined,
        recommendedAction: diag?.recommendedAction ?? undefined,
        callSummary: `${summaryPrefix}: ${errorMsg}`,
      }
    ),
    Lead.updateOne(
      { _id: lead._id },
      isScheduled
        ? {
            $set: {
              callStatus: "failed",
              followUpStatus: "failed",
              lastCallOutcome: "failed",
              callErrorReason: errorMsg,
              lastCallSummary: `${summaryPrefix}: ${errorMsg}`,
            },
            $unset: { preferredCallbackTime: "", callDelayMinutes: "" },
          }
        : {
            callStatus: "failed",
            lastCallOutcome: "failed",
            callErrorReason: errorMsg,
            lastCallSummary: `${summaryPrefix}: ${errorMsg}`,
          }
    ),
  ]);

  if (isScheduled) {
    await updateFollowUpHistoryEntry({
      leadId: lead._id.toString(),
      scheduleToken,
      inngestRunId: runId,
      status: "failed",
      callLogId,
      errorReason: errorMsg,
      outcomeSummary: `Automated dial failed: ${errorMsg}`,
      executedAt: executedAt || new Date(),
      completedAt: new Date(),
    });
  }

  await Promise.allSettled([
    (async () => {
      const { createSystemNotification } = await import("@/lib/notifications");
      await createSystemNotification({
        type: "call_failed",
        severity: "error",
        title: `${isScheduled ? "Scheduled Call" : "Call"} Failed — ${authorLabel}`,
        message: `${isScheduled ? "Scheduled call" : "Dial"} to ${lead.phoneNumber} failed: ${errorMsg}`,
        leadId: lead._id.toString(),
        callLogId,
        ...(scheduleToken ? { scheduleToken } : {}),
        linkUrl: `/leads/${lead._id}`,
        metadata: { phoneNumber: lead.phoneNumber, errorReason: errorMsg },
        dedupeKey: `call_failed_${callLogId}`,
      });
      const { scheduleFailedCallAutoRetry } = await import("@/lib/callRetryScheduler");
      await scheduleFailedCallAutoRetry({
        leadId: lead._id.toString(),
        callLogId,
        failureReason: errorMsg,
        isLiveChannel: isLive,
        triggerSource: "failed_call_3h_retry",
      });
    })(),
    (async () => {
      const { generateLeadContextEmailDraft } = await import("@/services/chat/chatFollowUpEmail.service");
      await generateLeadContextEmailDraft(lead._id.toString(), {
        mode: "auto",
        triggerSource: "post_call_trigger",
        autoDispatchIfAllowed: true,
        callLogId,
      });
    })(),
  ]);
}
