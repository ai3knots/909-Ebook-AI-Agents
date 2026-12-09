import { getActiveBrand } from '@/lib/activeBrand';
import { getBrand } from '@/lib/brands';
import { brandAdvisorName } from '@/lib/brands/advisor';
import { loadLeadChatInbox } from '@/services/leadChat/leadChatInbox.service';
import LeadChatsClient from './LeadChatsClient';

export const dynamic = 'force-dynamic';

/** Live Chats inbox for lead-only brands (e.g. Studio): chats and captured leads, no call tools. */
export default async function LeadChatsPage() {
  const brand = await getActiveBrand();
  const data = await loadLeadChatInbox(brand);
  const config = getBrand(brand);
  return (
    <LeadChatsClient data={data} companyName={config.company.legalName} advisorName={brandAdvisorName(config)} />
  );
}
