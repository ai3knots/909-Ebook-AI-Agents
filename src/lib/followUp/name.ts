/**
 * Greeting-name helper (pure, no imports).
 *
 * The CRM stores names like "Rev. Melissia Hart" whose first token is a title. Greeting
 * someone as "Rev." reads as a mistake, so titles are skipped and the first real name is used.
 */

const HONORIFICS = new Set([
  'mr', 'mrs', 'ms', 'miss', 'mx', 'dr', 'prof', 'professor', 'rev', 'reverend', 'pastor', 'fr', 'father',
  'sr', 'sister', 'br', 'brother', 'hon', 'sir', 'madam', 'dame', 'rabbi', 'imam', 'elder', 'bishop', 'deacon',
  'capt', 'captain', 'col', 'colonel', 'maj', 'major', 'sgt', 'lt', 'gen', 'coach',
]);

/**
 * Returns the name to greet someone with, or null when no plausible first name remains
 * (only titles, initials, handles or non-letters).
 */
export function pickGreetingName(displayName?: string | null): string | null {
  const tokens = (displayName || '')
    .split(/\s+/)
    .map((t) => t.trim())
    .filter(Boolean);

  for (const token of tokens) {
    const bare = token.replace(/[.,]/g, '');
    if (HONORIFICS.has(bare.toLowerCase())) continue;
    // plausible first name: letters (plus ' and -), at least 2 characters, no digits or @ handles
    if (/^[A-Za-zÀ-ÖØ-öø-ÿ][A-Za-zÀ-ÖØ-öø-ÿ'’-]+$/.test(bare)) return bare;
    return null;
  }
  return null;
}
