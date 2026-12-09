import crypto from 'crypto';
import { NextResponse } from 'next/server';
import { syncIncomingEmails } from '@/lib/imapSync';
import { getSessionUser } from '@/lib/auth';
import { getErrorMessage } from '@/lib/shared';

export const dynamic = 'force-dynamic';

function hasValidCronToken(request: Request): boolean {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret) return false;
  const auth = request.headers.get('authorization') || '';
  const token = auth.toLowerCase().startsWith('bearer ') ? auth.slice(7).trim() : '';
  if (!token) return false;
  const a = Buffer.from(token, 'utf8');
  const b = Buffer.from(secret, 'utf8');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export async function POST(request: Request) {
  const admin = await getSessionUser();
  if (!admin && !hasValidCronToken(request)) {
    return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const result = await syncIncomingEmails();
    return NextResponse.json(result);
  } catch (error: unknown) {
    return NextResponse.json(
      { success: false, error: getErrorMessage(error, 'Sync failed') },
      { status: 500 }
    );
  }
}

export async function GET(request: Request) {
  // Only permit GET for authorized cron callers; browsers/UI must use POST
  if (!hasValidCronToken(request)) {
    return NextResponse.json(
      { success: false, error: 'Method Not Allowed. Use POST to sync emails.' },
      { status: 405 }
    );
  }
  return POST(request);
}
