import InngestHealthClient from './InngestHealthClient';
import { buildInngestHealthReport } from '@/lib/inngestHealth';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export default async function InngestHealthPage() {
  const initialReport = await buildInngestHealthReport();
  return <InngestHealthClient initialReport={initialReport} />;
}
