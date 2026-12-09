import { NextResponse } from 'next/server';
import { seedAdminUser } from '@/lib/seedAdmin';
import { requireDebugRoute } from '@/lib/routeGuards';
import { getErrorMessage } from '@/lib/shared';

export async function GET() {
  const blocked = requireDebugRoute();
  if (blocked) return blocked;

  try {
    const result = await seedAdminUser();
    return NextResponse.json(result);
  } catch (error: unknown) {
    return NextResponse.json(
      { error: getErrorMessage(error, 'Failed to seed admin user') },
      { status: 500 }
    );
  }
}
