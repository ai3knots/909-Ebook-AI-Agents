/**
 * Pure formatting, author naming, email, regex, and date helpers.
 * Zero Node/Mongoose imports — safe in both Server and Client components.
 */

export interface AuthorNameLike {
  firstName?: string | null;
  lastName?: string | null;
  name?: string | null;
  authorName?: string | null;
}

/**
 * Resolves a clean display name for a lead/author with consistent fallback.
 */
export function getAuthorName(person?: AuthorNameLike | null, fallback = 'Author'): string {
  if (!person) return fallback;
  const combined = `${person.firstName || ''} ${person.lastName || ''}`.trim();
  if (combined) return combined;
  const alt = (person.authorName || person.name || '').trim();
  return alt || fallback;
}

/**
 * Returns 1–2 uppercase initials for avatar circles.
 */
export function getInitials(name?: string | null, fallback = 'A'): string {
  const clean = (name || '').trim();
  if (!clean) return fallback;
  const parts = clean.split(/\s+/).filter(Boolean);
  if (parts.length === 1) return parts[0].charAt(0).toUpperCase();
  return `${parts[0].charAt(0)}${parts[parts.length - 1].charAt(0)}`.toUpperCase();
}

/**
 * Formats a date as short US date (e.g. "Nov 20, 2026").
 */
export function formatShortDate(date?: Date | string | number | null): string {
  if (date === null || date === undefined || date === '') return '';
  const d = date instanceof Date ? date : new Date(date);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

/**
 * Formats a date & time in US Eastern time (e.g. "Nov 20, 2026, 2:15 PM EST").
 */
export function formatDateTimeEst(date?: Date | string | number | null): string {
  if (date === null || date === undefined || date === '') return '';
  const d = date instanceof Date ? date : new Date(date);
  if (Number.isNaN(d.getTime())) return '';
  return (
    d.toLocaleString('en-US', {
      timeZone: 'America/New_York',
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    }) + ' EST'
  );
}

/**
 * Returns today's full US Eastern date/time string for LLM prompts & logs.
 */
export function getCurrentEstDateTime(now: Date = new Date()): string {
  return (
    now.toLocaleString('en-US', {
      timeZone: 'America/New_York',
      weekday: 'long',
      year: 'numeric',
      month: 'long',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    }) + ' EST'
  );
}

/**
 * Lightweight email format check used across forms, actions, and extractors.
 */
export function isValidEmail(email?: string | null): boolean {
  if (!email) return false;
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email).trim());
}

/**
 * Escapes special RegExp characters for safe MongoDB / JS regex queries.
 */
export function escapeRegex(value: string): string {
  return String(value || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Escapes raw text for safe HTML interpolation (emails, error pages, etc.).
 */
export function escapeHtml(value: string): string {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
