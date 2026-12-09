import { NextResponse } from 'next/server';
import connectDB from '@/lib/mongodb';
import ChatLog from '@/models/ChatLog';
import { requireDebugRoute } from '@/lib/routeGuards';

export const dynamic = 'force-dynamic';

export async function GET() {
  const blocked = requireDebugRoute();
  if (blocked) return blocked;

  await connectDB();
  const recentLogs = await ChatLog.find().sort({ updatedAt: -1 }).limit(5).lean();

  return NextResponse.json({
    recentLogs: recentLogs.map((l: any) => ({
      id: l._id,
      platform: l.platform,
      senderPsid: l.senderPsid,
      messageCount: l.messages?.length,
      lastMessage: l.messages?.[l.messages?.length - 1],
      updatedAt: l.updatedAt,
    })),
  });
}
