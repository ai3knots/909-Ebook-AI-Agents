/**
 * Pure phone normalization & US formatting helpers.
 * Safe in both Server and Client components.
 */

/** Strips all non-numeric characters from a phone string. */
export function normalizePhoneDigits(phone?: string | null): string {
  return String(phone || '').replace(/\D/g, '');
}

/** Returns the last 10 digits for canonical US phone matching (or empty string if <10 digits). */
export function getPhoneLast10(phone?: string | null): string {
  const digits = normalizePhoneDigits(phone);
  return digits.length >= 10 ? digits.slice(-10) : '';
}

/**
 * Mongo regex source matching any stored phone that ends in these 10 digits, whatever formatting
 * characters sit between them ("+1 (470) 487-8977" matches "4704878977").
 */
export function buildPhoneSuffixRegex(last10: string): string {
  return last10.split('').join('\\D*') + '$';
}

/** Returns true if the phone value has at least 10 real digits and is not a placeholder. */
export function hasValidPhoneDigits(phone?: string | null): boolean {
  const clean = String(phone || '').trim();
  if (!clean || clean === 'pending_phone') return false;
  return normalizePhoneDigits(clean).length >= 10;
}

/** Formats a 10- or 11-digit US phone number as "(470) 487-8977". Falls back to raw input. */
export function formatUsPhone(phone?: string | null): string {
  const raw = String(phone || '').trim();
  if (!raw) return '';
  const digits = normalizePhoneDigits(raw);
  const ten = digits.length === 11 && digits.startsWith('1') ? digits.slice(1) : digits;
  if (ten.length === 10) {
    return `(${ten.slice(0, 3)}) ${ten.slice(3, 6)}-${ten.slice(6)}`;
  }
  return raw;
}
