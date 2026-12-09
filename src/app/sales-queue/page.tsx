import { getActiveBrand } from '@/lib/activeBrand';
import { listSalesQueue } from '@/services/handoff/salesQueue.service';
import SalesQueueClient from './SalesQueueClient';

export const dynamic = 'force-dynamic';

/** Leads the AI caller could not reach and handed to a person (3 × SIP 603 or 5 unconnected calls). */
export default async function SalesQueuePage() {
  const items = await listSalesQueue(await getActiveBrand());
  return <SalesQueueClient items={items} />;
}
