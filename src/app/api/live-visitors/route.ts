import { NextResponse } from 'next/server';
import { getSessionUser } from '@/lib/auth';
import { getActiveBrand } from '@/lib/activeBrand';
import { loadLiveVisitors } from '@/services/liveVisitors/liveVisitors.service';

export const dynamic = 'force-dynamic';

/** GET /api/live-visitors: visitors on the active workspace brand's website right now. */
export async function GET() {
  if (!(await getSessionUser())) {
    return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
  }
  const data = await loadLiveVisitors(await getActiveBrand());
  return NextResponse.json({ success: true, ...data });
}
