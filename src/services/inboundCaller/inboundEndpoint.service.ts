import { getPhoneLast10 } from '@/lib/shared';
import { deriveAdvisorNameFromAgentName } from '@/lib/leadContextBuilder';
import { LIVE_CHAT_ADVISOR, resolveLiveChatAdvisorName } from '@/lib/liveChatAdvisorConfig';

export interface InboundEndpoint {
  isLiveEndpoint: boolean;
  liveAdvisorName: string;
  smmAdvisorName: string;
}

const DEFAULT_SMM_ADVISOR = 'Emma';

/**
 * The live (Alex) agent and number as set in the admin panel. Nothing is hard-coded here: the number and
 * agent change from the admin, so only the saved settings (or the shared config default agent) are used.
 */
async function loadLiveSettings() {
  const [{ getNewLiveChatRuntimeConfig }, { getActiveChatToCallCredentials }] = await Promise.all([
    import('@/actions/newLiveChatHub.actions'),
    import('@/actions/chatToCallConfig.actions'),
  ]);
  const [runtime, live, smm] = await Promise.all([
    getNewLiveChatRuntimeConfig().catch(() => null),
    getActiveChatToCallCredentials('live').catch(() => null),
    getActiveChatToCallCredentials('smm').catch(() => null),
  ]);
  return {
    liveAgentId: live?.agentId || runtime?.voiceAgentId || LIVE_CHAT_ADVISOR.defaultVoiceAgentId,
    livePhoneLast10: getPhoneLast10(live?.phoneNumber || runtime?.outboundPhoneNumber),
    liveAdvisorName: resolveLiveChatAdvisorName(
      deriveAdvisorNameFromAgentName(live?.agentName || runtime?.voiceAgentName) || runtime?.advisorName
    ),
    smmAdvisorName: deriveAdvisorNameFromAgentName(smm?.agentName) || DEFAULT_SMM_ADVISOR,
  };
}

/** Which advisor answers this inbound call: the live agent (by agent id or by the number dialled) or SMM. */
export async function resolveInboundEndpoint(agentId: string, calledNumber: string): Promise<InboundEndpoint> {
  const s = await loadLiveSettings();
  const calledLast10 = getPhoneLast10(calledNumber);
  const isLiveEndpoint =
    (Boolean(agentId) && agentId === s.liveAgentId) ||
    (Boolean(calledLast10) && calledLast10 === s.livePhoneLast10);
  return { isLiveEndpoint, liveAdvisorName: s.liveAdvisorName, smmAdvisorName: s.smmAdvisorName };
}

/** Used when settings could not be read at all: the live channel is the active one. */
export const FALLBACK_INBOUND_ENDPOINT: InboundEndpoint = {
  isLiveEndpoint: true,
  liveAdvisorName: LIVE_CHAT_ADVISOR.name,
  smmAdvisorName: DEFAULT_SMM_ADVISOR,
};
