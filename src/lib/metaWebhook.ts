import crypto from 'crypto';
import { NextResponse } from 'next/server';

/**
 * Handles the standard Meta Webhook GET verification handshake (`hub.mode`, `hub.verify_token`, `hub.challenge`).
 * Returns a NextResponse when verification query params are present, or `null` when the request
 * is a normal health/status GET so the caller can return its status JSON or 400.
 */
export function handleMetaWebhookVerify(request: Request, label: string): NextResponse | null {
  const { searchParams } = new URL(request.url);
  const mode = searchParams.get('hub.mode');
  const token = searchParams.get('hub.verify_token');
  const challenge = searchParams.get('hub.challenge');

  if (!mode && !token) {
    return null;
  }

  const verifyToken = process.env.META_VERIFY_TOKEN;
  if (mode === 'subscribe' && verifyToken && token === verifyToken) {
    console.log(`✅ [${label}] Webhook verified successfully by Meta.`);
    return new NextResponse(challenge || '', { status: 200 });
  }

  console.warn(`❌ [${label}] Verification failed: Token mismatch or missing META_VERIFY_TOKEN.`);
  return new NextResponse('Forbidden', { status: 403 });
}

/**
 * Verifies Meta's `X-Hub-Signature-256` HMAC-SHA256 header when `META_APP_SECRET` is configured.
 * If `META_APP_SECRET` is unset, returns true so environments without app-secret verification keep working.
 */
export function verifyMetaWebhookSignature(
  rawBody: string,
  signatureHeader: string | null,
  secret: string | undefined = process.env.META_APP_SECRET
): boolean {
  if (!secret) return true;
  if (!signatureHeader || !signatureHeader.startsWith('sha256=')) return false;

  const providedHex = signatureHeader.slice('sha256='.length).trim();
  const expectedHex = crypto.createHmac('sha256', secret).update(rawBody, 'utf8').digest('hex');

  const bufA = Buffer.from(providedHex, 'utf8');
  const bufB = Buffer.from(expectedHex, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

