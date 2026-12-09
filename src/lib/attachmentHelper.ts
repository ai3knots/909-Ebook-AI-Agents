/**
 * Resolves attachment URLs reliably across local, SSR, and cross-origin iframe environments.
 */
export function resolveAttachmentUrl(url?: string, preferredHost?: string): string {
  if (!url) return '';
  const trimmed = url.trim();

  // If already absolute or blob/data url, return as-is
  if (
    trimmed.startsWith('http://') ||
    trimmed.startsWith('https://') ||
    trimmed.startsWith('blob:') ||
    trimmed.startsWith('data:')
  ) {
    return trimmed;
  }

  // If relative path pointing to uploads
  const normalizedPath = trimmed.startsWith('/') ? trimmed : `/${trimmed}`;

  // If a preferred backend origin is provided (e.g. from apiEndpoint or widget config)
  if (preferredHost && preferredHost.startsWith('http')) {
    return `${preferredHost.replace(/\/$/, '')}${normalizedPath}`;
  }

  // If running in browser and on the same host, relative is fine
  if (typeof window !== 'undefined' && window.location?.origin) {
    return `${window.location.origin}${normalizedPath}`;
  }

  // Default fallback to configured public app url
  const appUrl = process.env.NEXT_PUBLIC_APP_URL || '';
  if (appUrl) {
    return `${appUrl.replace(/\/$/, '')}${normalizedPath}`;
  }

  return normalizedPath;
}

