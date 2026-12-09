import { NextResponse } from 'next/server';
import { MARKETING_PLANS_LIST } from '@/lib/marketingPlansConfig';

export async function GET() {
  const data = MARKETING_PLANS_LIST.map((plan) => ({
    id: plan.id,
    name: plan.name,
    durationMonths: plan.durationMonths,
    price: plan.minPrice,
    maxPrice: plan.maxPrice,
    priceRange: plan.priceLabel,
    complimentaryPublishing: plan.complimentaryPublishing,
    complimentaryNote: plan.complimentaryNote,
    features: plan.features,
  }));
  return NextResponse.json({ success: true, data });
}
