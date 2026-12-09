import { NextResponse } from 'next/server';
import { getSessionUser } from '@/lib/auth';
import { getErrorMessage } from '@/lib/shared';
import { loadLiveChatHistory } from '@/app/new-live-chat/services/liveChatServer.service';
import { getActiveBrand } from '@/lib/activeBrand';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/** Older Live Chat sessions for /live-stats, loaded after the recent window has rendered. */
export async function GET(request: Request) {
  const admin = await getSessionUser();
  if (!admin) {
    return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
  }

  const beforeRaw = new URL(request.url).searchParams.get('before') || '';
  const before = new Date(beforeRaw);
  if (!beforeRaw || Number.isNaN(before.getTime())) {
    return NextResponse.json({ success: false, error: 'Invalid "before" timestamp' }, { status: 400 });
  }

  try {
    const history = await loadLiveChatHistory(before, await getActiveBrand());
    return NextResponse.json({ success: true, ...history });
  } catch (error: unknown) {
    return NextResponse.json(
      { success: false, error: getErrorMessage(error, 'Failed to load history') },
      { status: 500 }
    );
  }
}
