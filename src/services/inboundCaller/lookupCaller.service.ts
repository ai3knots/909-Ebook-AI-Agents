import { NextResponse } from 'next/server';
import connectDB from '@/lib/mongodb';
import Lead from '@/models/Lead';
import { buildPhoneSuffixRegex, getPhoneLast10 } from '@/lib/shared';
import { FALLBACK_INBOUND_ENDPOINT, resolveInboundEndpoint } from './inboundEndpoint.service';
import { buildNewCallerResponse } from './newCallerResponse';
import { buildKnownCallerResponse } from './knownCallerResponse';

export interface InboundCallInfo {
  callerPhone: string;
  agentId: string;
  calledNumber: string;
}

/** ElevenLabs conversation-initiation webhook body: caller_id, agent_id, called_number. */
export function parseInboundCallBody(body: Record<string, any>): InboundCallInfo {
  return {
    callerPhone: String(body.caller_id || body.phone_number || '').trim(),
    agentId: String(body.agent_id || '').trim(),
    calledNumber: String(body.called_number || body.to_number || '').trim(),
  };
}

/** Greeting + dynamic variables for an inbound call: the author's full history if we know them. */
export async function lookupInboundCaller(call: InboundCallInfo): Promise<NextResponse> {
  await connectDB();
  const endpoint = await resolveInboundEndpoint(call.agentId, call.calledNumber).catch(() => FALLBACK_INBOUND_ENDPOINT);
  const advisor = endpoint.isLiveEndpoint ? endpoint.liveAdvisorName : endpoint.smmAdvisorName;
  const last10 = getPhoneLast10(call.callerPhone);
  if (!last10) return buildNewCallerResponse(endpoint.isLiveEndpoint, advisor, call.callerPhone);

  console.log(
    `📞 [lookup-caller] Incoming call: caller=[${call.callerPhone}] agent=[${call.agentId || 'n/a'}] called=[${call.calledNumber || 'n/a'}] isLiveEndpoint=${endpoint.isLiveEndpoint}`
  );
  const lead = await Lead.findOne({ phoneNumber: { $regex: buildPhoneSuffixRegex(last10) } }).sort({ updatedAt: -1 });
  if (!lead) {
    console.log(`📞 [lookup-caller] Caller [${call.callerPhone}] not in CRM — ${advisor} reception greeting.`);
    return buildNewCallerResponse(endpoint.isLiveEndpoint, advisor, call.callerPhone);
  }
  return buildKnownCallerResponse(lead, call.callerPhone, call.agentId, endpoint);
}

/**
 * When anything above throws, the call must still start: answer with the plain reception greeting
 * (HTTP 200) instead of a 500, which would leave the agent with no greeting and no variables.
 */
export function safeInboundFallback(call: InboundCallInfo): NextResponse {
  const { isLiveEndpoint, liveAdvisorName } = FALLBACK_INBOUND_ENDPOINT;
  return buildNewCallerResponse(isLiveEndpoint, liveAdvisorName, call.callerPhone);
}
