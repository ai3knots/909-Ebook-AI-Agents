import crypto from 'crypto';
import { normalizePhoneDigits } from '@/lib/shared';

function safeTimingEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

/**
 * Verifies ElevenLabs `ElevenLabs-Signature` HMAC-SHA256 header.
 * - If `secret` is NOT configured, permits the request (local/dev testing).
 * - If `secret` IS configured, strictly requires a valid signature header (never bypasses on missing header).
 */
export function verifyElevenLabsSignature(
  signatureHeader: string | null,
  rawBody: string,
  secret?: string
): boolean {
  if (!secret) return true;
  if (!signatureHeader) return false;

  try {
    const parts = signatureHeader.split(',');
    let timestamp = '';
    let hash = '';

    for (const part of parts) {
      const [k, v] = part.trim().split('=');
      if (k === 't') timestamp = v;
      if (k === 'v0' || k === 'v1' || k === 'v') hash = v;
    }

    if (timestamp && hash) {
      const expected = crypto
        .createHmac('sha256', secret)
        .update(`${timestamp}.${rawBody}`)
        .digest('hex');
      return safeTimingEqual(hash, expected);
    }

    const directExpected = crypto
      .createHmac('sha256', secret)
      .update(rawBody)
      .digest('hex');
    return safeTimingEqual(signatureHeader, directExpected);
  } catch (err) {
    console.error('Signature verification error:', err);
    return false;
  }
}

export function formatDigitFlexiblePhoneRegex(last10: string): string {
  return last10.split('').join('\\D*') + '$';
}

const PLACEHOLDER_VALUES = new Set([
  'unknown',
  'not specified',
  'not provided',
  'not yet shared',
  'your book',
  'your book project',
  'book project',
  'in progress',
  'inbound caller',
  'author',
  'visitor',
  'there',
]);

export function isPlaceholderValue(val?: string | null): boolean {
  if (!val) return true;
  const clean = val.trim().toLowerCase();
  return !clean || PLACEHOLDER_VALUES.has(clean);
}

export function findKeyDeep(obj: any, keys: string[]): any {
  if (!obj || typeof obj !== 'object') return null;
  for (const key of keys) {
    if (obj[key] !== undefined && obj[key] !== null && obj[key] !== '') {
      return obj[key];
    }
  }
  for (const k in obj) {
    if (obj[k] && typeof obj[k] === 'object') {
      const found = findKeyDeep(obj[k], keys);
      if (found !== undefined && found !== null && found !== '') return found;
    }
  }
  return null;
}

const PHONE_LOOKUP_KEYS = [
  'external_number',
  'caller_id',
  'callerId',
  'phone_number',
  'phoneNumber',
  'from',
  'from_number',
  'to',
  'to_number',
  'confirmed_phone',
];

export function findPhoneNumberDeep(obj: any): string | null {
  if (!obj) return null;
  const val = findKeyDeep(obj, PHONE_LOOKUP_KEYS);
  if (val) {
    const str = typeof val === 'object' ? val.value || val.phone || '' : String(val);
    if (normalizePhoneDigits(str).length >= 10) return String(str).trim();
  }
  return null;
}

