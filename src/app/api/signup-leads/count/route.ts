import { NextResponse } from 'next/server';
import connectDB from '@/lib/mongodb';
import Lead from '@/models/Lead';
import { brandFilter } from '@/lib/shared';
import { getActiveBrand } from '@/lib/activeBrand';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    await connectDB();

    const filter = {
      ...brandFilter(await getActiveBrand()),
      $or: [{ leadSource: 'signup_form' }, { source: 'Website Sign Up' }],
    };

    const [totalCount, pendingCount] = await Promise.all([
      Lead.countDocuments(filter),
      Lead.countDocuments({ ...filter, callStatus: 'pending' }),
    ]);

    return NextResponse.json({
      success: true,
      totalCount,
      pendingCount,
    });
  } catch {
    return NextResponse.json(
      { success: false, totalCount: 0, pendingCount: 0 },
      { status: 500 }
    );
  }
}

