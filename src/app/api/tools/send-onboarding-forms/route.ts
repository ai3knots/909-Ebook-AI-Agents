import { NextResponse } from 'next/server';
import { sendOnboardingForms } from '@/services/billing/onboardingForms.service';
import { isToolRequestAuthorized, toolUnauthorizedResponse } from '@/lib/toolAuth';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  if (!isToolRequestAuthorized(request)) return toolUnauthorizedResponse();
  const body = await request.json().catch(() => ({}));
  const result = await sendOnboardingForms(body);
  return NextResponse.json(result);
}
