import ChatWidget from '@/components/ChatWidget';
import NewLiveChatDashboardClient from './NewLiveChatDashboardClient';
import { loadNewLiveChatDashboardData } from './services/liveChatServer.service';
import { getActiveBrand } from '@/lib/activeBrand';
import { getBrand } from '@/lib/brands';
import { withBrandAdvisor } from '@/lib/brands/advisor';

export const dynamic = 'force-dynamic';

export default async function NewLiveChatPage({
  searchParams,
}: {
  searchParams: Promise<{ embed?: string }>;
}) {
  const resolvedParams = await searchParams;
  const isEmbed = resolvedParams?.embed === 'true';

  if (isEmbed) {
    return (
      <div className="w-full h-screen bg-slate-950 flex flex-col overflow-hidden">
        <ChatWidget
          inline={true}
          initialOpen={true}
          apiEndpoint="/api/new-live-chat"
          proactive={true}
        />
      </div>
    );
  }

  const brand = await getActiveBrand();
  const { chats, liveLeads, liveCalls, initialConfig, initialWidgetConfig, serverNowMs } =
    await loadNewLiveChatDashboardData({ brand, chattedOnly: true });

  return (
    <NewLiveChatDashboardClient
      brandKey={brand}
      initialChats={chats}
      initialLeads={liveLeads}
      initialCalls={liveCalls}
      initialConfig={withBrandAdvisor(initialConfig, brand)}
      initialWidgetConfig={initialWidgetConfig}
      initialServerNow={serverNowMs}
      callTools={getBrand(brand).capabilities.aiOutboundCall}
    />
  );
}
