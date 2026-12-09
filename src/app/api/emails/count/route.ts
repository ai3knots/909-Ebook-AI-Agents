import { NextResponse } from 'next/server';
import connectDB from '@/lib/mongodb';
import EmailMessage from '@/models/EmailMessage';
import Lead from '@/models/Lead';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    await connectDB();

    const [unreadInboxCount, totalInboxCount, sentCount, draftsCount] = await Promise.all([
      EmailMessage.countDocuments({ direction: 'inbound', status: 'unread' }),
      EmailMessage.countDocuments({ direction: 'inbound' }),
      EmailMessage.countDocuments({ direction: 'outbound' }),
      Lead.countDocuments({ 'emailDraft.status': 'pending_approval' }),
    ]);

    return NextResponse.json({
      success: true,
      unreadInboxCount,
      totalInboxCount,
      sentCount,
      draftsCount,
    });
  } catch (error: any) {
    return NextResponse.json(
      {
        success: false,
        unreadInboxCount: 0,
        totalInboxCount: 0,
        sentCount: 0,
        draftsCount: 0,
      },
      { status: 500 }
    );
  }
}

