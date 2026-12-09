import { NextRequest, NextResponse } from 'next/server';
import { markNotificationsRead } from '@/lib/notifications';
import { getActiveBrand } from '@/lib/activeBrand';

export async function POST(request: NextRequest) {
  try {
    const body = await request.json().catch(() => ({}));
    const result = await markNotificationsRead({
      id: typeof body?.id === 'string' ? body.id : undefined,
      markAll: Boolean(body?.markAll),
      brand: await getActiveBrand(),
    });
    return NextResponse.json(result);
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error?.message || 'Failed to mark notifications read' },
      { status: 500 }
    );
  }
}

