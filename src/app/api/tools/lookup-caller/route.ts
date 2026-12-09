import {
  lookupInboundCaller,
  parseInboundCallBody,
  safeInboundFallback,
} from '@/services/inboundCaller/lookupCaller.service';

export const dynamic = 'force-dynamic';

/** ElevenLabs conversation-initiation webhook: greeting + dynamic variables for an inbound caller. */
export async function POST(request: Request) {
  const call = parseInboundCallBody(await request.json().catch(() => ({})));
  try {
    return await lookupInboundCaller(call);
  } catch (error) {
    console.error('❌ [lookup-caller] Lookup failed, answering with the plain reception greeting:', error);
    return safeInboundFallback(call);
  }
}
