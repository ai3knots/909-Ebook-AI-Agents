import { getActiveBrand } from '@/lib/activeBrand';
import { getBrand } from '@/lib/brands';
import { loadLiveVisitors } from '@/services/liveVisitors/liveVisitors.service';
import LiveVisitorsClient from './LiveVisitorsClient';

export const dynamic = 'force-dynamic';

/** Who is on the active brand's website right now (left visitors move to Live Stats history). */
export default async function LiveVisitorsPage() {
  const brand = getBrand(await getActiveBrand());
  const { visitors, serverNowMs } = await loadLiveVisitors(brand.key);
  return (
    <LiveVisitorsClient
      initialVisitors={visitors}
      serverNowMs={serverNowMs}
      companyName={brand.company.legalName}
      chatHrefBase={brand.capabilities.leadChatInbox ? '/lead-chats?chat=' : '/chats/'}
      showStatsLink
    />
  );
}
