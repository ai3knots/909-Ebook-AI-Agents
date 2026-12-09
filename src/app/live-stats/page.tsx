import LiveStatsClient from './LiveStatsClient';
import { loadNewLiveChatDashboardData } from '../new-live-chat/services/liveChatServer.service';
import { getActiveBrand } from '@/lib/activeBrand';
import { getBrand } from '@/lib/brands';
import { withBrandAdvisor } from '@/lib/brands/advisor';

export const dynamic = 'force-dynamic';

/** First paint renders only this recent window; older history streams in from the client. */
const INITIAL_WINDOW_HOURS = 48;

export default async function LiveStatsPage() {
  const brand = await getActiveBrand();
  const { chats, liveLeads, liveCalls, initialConfig, serverNowMs, historyBefore } =
    await loadNewLiveChatDashboardData({ recentHours: INITIAL_WINDOW_HOURS, brand });

  return (
    <LiveStatsClient
      initialChats={chats}
      initialLeads={liveLeads}
      initialCalls={liveCalls}
      initialConfig={withBrandAdvisor(initialConfig, brand)}
      initialServerNow={serverNowMs}
      historyBefore={historyBefore}
      brandKey={brand}
      defaultDomain={getBrand(brand).domains[0]}
    />
  );
}
