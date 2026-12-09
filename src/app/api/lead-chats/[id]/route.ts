import { NextResponse } from 'next/server';
import { getSessionUser } from '@/lib/auth';
import { loadInboxTranscript } from '@/services/leadChat/leadChatTranscript.service';

export const dynamic = 'force-dynamic';

/**
 * GET /api/lead-chats/:id: full transcript of one chat for the Live Chats inbox drawer.
 * 404 unless the chat belongs to one of the signed-in user's brands.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await getSessionUser())) {
    return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
  }
  const { id } = await params;
  const transcript = await loadInboxTranscript(id);
  if (!transcript) return NextResponse.json({ success: false, error: 'Chat not found' }, { status: 404 });
  return NextResponse.json({ success: true, ...transcript });
}
