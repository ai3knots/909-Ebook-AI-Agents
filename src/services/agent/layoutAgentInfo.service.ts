import { getAgentDetails, getAgents } from '@/lib/elevenlabs';

/**
 * ElevenLabs agent info for the dashboard top bar (agent switcher).
 *
 * The root layout renders on every page, and these are two slow external API calls (~0.5-1 s each),
 * so they run in parallel and are cached briefly in memory. Saving or switching an agent clears
 * the cache (see agent.actions.ts).
 */
export interface LayoutAgentInfo {
  currentAgentName: string;
  allAgents: unknown[];
}

const TTL_MS = 60_000;
const DEFAULT_AGENT_NAME = 'Emma-American';
const EMPTY_INFO: LayoutAgentInfo = { currentAgentName: DEFAULT_AGENT_NAME, allAgents: [] };

const cache = new Map<string, { info: LayoutAgentInfo; expiresAt: number }>();

async function loadLayoutAgentInfo(agentId: string): Promise<LayoutAgentInfo> {
  const [details, list] = await Promise.all([getAgentDetails(agentId), getAgents()]);
  return {
    currentAgentName: details?.name || DEFAULT_AGENT_NAME,
    allAgents: Array.isArray(list?.agents) ? list.agents : [],
  };
}

export async function getLayoutAgentInfo(agentId: string | undefined): Promise<LayoutAgentInfo> {
  if (!agentId) return EMPTY_INFO;
  const hit = cache.get(agentId);
  if (hit && Date.now() < hit.expiresAt) return hit.info;
  const info = await loadLayoutAgentInfo(agentId);
  cache.set(agentId, { info, expiresAt: Date.now() + TTL_MS });
  return info;
}

/** Call after an agent is renamed, edited or switched so the top bar shows fresh data. */
export function clearLayoutAgentInfoCache(): void {
  cache.clear();
}
