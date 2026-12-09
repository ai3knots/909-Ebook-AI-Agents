import { NextRequest } from 'next/server';
import { processPostCallWebhook } from '@/services/webhooks/postCall.service';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  return processPostCallWebhook(request);
}
