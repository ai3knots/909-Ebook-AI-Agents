/**
 * Real-time IP extraction, Geolocation, and Complete Address Resolver
 * Multi-Tier Waterfall:
 * 1. CDN Complete Header Check (cf-ipcountry + cf-region / cf-ipcity)
 * 2. ip-api.com (detailed: Country + State/Region + City + Postal Zip)
 * 3. ipwho.is (detailed backup: Country + State/Region + City + Postal Zip)
 * 4. api.country.is (ultra-fast country fallback)
 * 5. CDN Country Header Check (cf-ipcountry fallback)
 * 6. Browser Timezone mapping fallback
 */

export interface GeoResult {
  ip: string;
  country: string;
  countryCode: string;
  city?: string;
  region?: string;       // State or Province, e.g. "Virginia"
  regionCode?: string;   // State Code, e.g. "VA"
  postalCode?: string;   // Zip / Postal code, e.g. "20110"
  fullAddress?: string;  // Formatted address, e.g. "Manassas, Virginia 20110, United States"
}

const GEO_CACHE_MAX_SIZE = 2000;
const GEO_CACHE_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours

interface CachedGeoEntry {
  result: GeoResult;
  expiresAt: number;
}

declare global {
  // eslint-disable-next-line no-var
  var __mphGeoCache: Map<string, CachedGeoEntry> | undefined;
}

const geoCache: Map<string, CachedGeoEntry> =
  globalThis.__mphGeoCache ||
  (globalThis.__mphGeoCache = new Map<string, CachedGeoEntry>());

function getCachedGeo(ip: string): GeoResult | null {
  const entry = geoCache.get(ip);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    geoCache.delete(ip);
    return null;
  }
  return entry.result;
}

function setCachedGeo(ip: string, result: GeoResult) {
  if (geoCache.size >= GEO_CACHE_MAX_SIZE && !geoCache.has(ip)) {
    const oldestKey = geoCache.keys().next().value;
    if (oldestKey) geoCache.delete(oldestKey);
  }
  geoCache.set(ip, {
    result,
    expiresAt: Date.now() + GEO_CACHE_TTL_MS,
  });
}

let regionNames: Intl.DisplayNames | null = null;

try {
  regionNames = new Intl.DisplayNames(['en'], { type: 'region' });
} catch {
  // Fallback if environment doesn't support
}

/**
 * Formats a clean human-readable address string from location components.
 */
export function formatFullAddress(parts: {
  city?: string;
  region?: string;
  regionCode?: string;
  postalCode?: string;
  country?: string;
}): string {
  const segments: string[] = [];
  if (parts.city) segments.push(parts.city);

  const stateOrRegion = parts.region || parts.regionCode;
  if (stateOrRegion) {
    segments.push(parts.postalCode ? `${stateOrRegion} ${parts.postalCode}` : stateOrRegion);
  } else if (parts.postalCode) {
    segments.push(parts.postalCode);
  }

  if (parts.country && parts.country !== 'Unknown') {
    segments.push(parts.country);
  }

  return segments.join(', ');
}

/**
 * Converts a 2-letter ISO country code into its corresponding Unicode Flag Emoji.
 */
export function getCountryFlagEmoji(countryCode?: string): string {
  if (!countryCode || countryCode.length !== 2) return '🌐';
  const upper = countryCode.toUpperCase();
  if (upper === 'XX' || upper === 'T1' || upper === 'UN' || upper === 'LO') return '🌐';
  try {
    const codePoints = upper.split('').map((char) => 127397 + char.charCodeAt(0));
    return String.fromCodePoint(...codePoints);
  } catch {
    return '🌐';
  }
}

/**
 * Extracts the real client IP from incoming request headers.
 */
export function extractClientIp(request: Request): string {
  const cfIp = request.headers.get('cf-connecting-ip');
  if (cfIp) return cfIp.trim();

  const realIp = request.headers.get('x-real-ip');
  if (realIp) return realIp.trim();

  const forwarded = request.headers.get('x-forwarded-for');
  if (forwarded) {
    const first = forwarded.split(',')[0].trim();
    if (first) return first;
  }

  return '';
}

/**
 * Determines whether an IP address is a private/local network address.
 */
function isPrivateIp(ip: string): boolean {
  if (!ip) return true;
  if (ip === '127.0.0.1' || ip === '::1' || ip === 'localhost') return true;
  if (ip.startsWith('10.') || ip.startsWith('192.168.') || ip.startsWith('fc00:') || ip.startsWith('fe80:')) return true;
  if (/^172\.(1[6-9]|2[0-9]|3[0-1])\./.test(ip)) return true;
  return false;
}

/**
 * Common timezone prefix to country code mapping fallback
 */
function countryCodeFromTimeZone(tz?: string): string | null {
  if (!tz) return null;
  const t = tz.toLowerCase();
  if (t.startsWith('america/new_york') || t.startsWith('america/chicago') || t.startsWith('america/los_angeles') || t.startsWith('america/denver') || t.startsWith('america/phoenix') || t.startsWith('america/detroit') || t.startsWith('america/indiana')) return 'US';
  if (t.startsWith('america/toronto') || t.startsWith('america/vancouver') || t.startsWith('america/montreal') || t.startsWith('america/edmonton')) return 'CA';
  if (t.startsWith('europe/london')) return 'GB';
  if (t.startsWith('asia/karachi')) return 'PK';
  if (t.startsWith('asia/dubai')) return 'AE';
  if (t.startsWith('asia/kolkata') || t.startsWith('asia/calcutta')) return 'IN';
  if (t.startsWith('australia/')) return 'AU';
  if (t.startsWith('europe/paris')) return 'FR';
  if (t.startsWith('europe/berlin')) return 'DE';
  return null;
}

/**
 * Resolves an IP address to Country, State, City, and Complete Address using a resilient multi-tier waterfall.
 */
export async function resolveIpToCountry(
  ip: string,
  headers?: Headers,
  timeZoneHint?: string
): Promise<GeoResult> {
  // 1. Private or Localhost IP
  if (isPrivateIp(ip)) {
    return {
      ip: ip || '127.0.0.1',
      country: 'Localhost',
      countryCode: 'LOCAL',
      fullAddress: 'Localhost Environment',
    };
  }

  // 2. In-Memory LRU Cache Hit (0ms)
  const cached = getCachedGeo(ip);
  if (cached && (cached.region || cached.city || cached.country !== 'Unknown')) {
    return cached;
  }

  const cleanIp = encodeURIComponent(ip.trim());
  const requestHeaders = {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
    'Accept': 'application/json',
  };

  // 3. CDN Headers Check (If Cloudflare or Vercel provides both Country and Region/City)
  const cfCountry = headers?.get('cf-ipcountry') || headers?.get('x-vercel-ip-country');
  const cfCity = headers?.get('cf-ipcity') || headers?.get('x-vercel-ip-city') || '';
  const cfRegion = headers?.get('cf-region') || headers?.get('x-vercel-ip-country-region') || '';
  const cfRegionCode = headers?.get('cf-region-code') || '';
  const cfPostal = headers?.get('cf-postal-code') || '';

  if (cfCountry && cfCountry.length === 2 && cfCountry !== 'XX' && cfCountry !== 'T1' && (cfCity || cfRegion)) {
    let countryName = cfCountry;
    try {
      countryName = regionNames ? (regionNames.of(cfCountry.toUpperCase()) || cfCountry) : cfCountry;
    } catch { }
    const fullAddress = formatFullAddress({
      city: cfCity,
      region: cfRegion,
      regionCode: cfRegionCode,
      postalCode: cfPostal,
      country: countryName,
    });
    const result: GeoResult = {
      ip,
      country: countryName,
      countryCode: cfCountry.toUpperCase(),
      city: cfCity || undefined,
      region: cfRegion || undefined,
      regionCode: cfRegionCode || undefined,
      postalCode: cfPostal || undefined,
      fullAddress: fullAddress || countryName,
    };
    setCachedGeo(ip, result);
    return result;
  }

  // Tier 1: ip-api.com (Detailed Geo: State/Region + City + Postal Zip + Country)
  try {
    const res = await fetch(
      `http://ip-api.com/json/${cleanIp}?fields=status,message,country,countryCode,region,regionName,city,zip,timezone`,
      {
        headers: requestHeaders,
        signal: AbortSignal.timeout(3500),
      }
    );
    if (res.ok) {
      const data = await res.json();
      if (data && data.status === 'success' && data.countryCode) {
        const code = data.countryCode.toUpperCase();
        const country = data.country || code;
        const region = data.regionName || data.region || undefined;
        const regionCode = data.region || undefined;
        const city = data.city || undefined;
        const postalCode = data.zip || undefined;
        const fullAddress = formatFullAddress({ city, region, regionCode, postalCode, country });

        const result: GeoResult = {
          ip,
          country,
          countryCode: code,
          region,
          regionCode,
          city,
          postalCode,
          fullAddress: fullAddress || country,
        };
        setCachedGeo(ip, result);
        return result;
      }
    }
  } catch {
    // try next provider
  }

  // Tier 2: ipwho.is (Complete address backup: State/Region + City + Postal + Country)
  try {
    const res = await fetch(`https://ipwho.is/${cleanIp}`, {
      headers: requestHeaders,
      signal: AbortSignal.timeout(3500),
    });
    if (res.ok) {
      const data = await res.json();
      if (data && data.success && data.country_code) {
        const code = data.country_code.toUpperCase();
        const country = data.country || code;
        const region = data.region || undefined;
        const regionCode = data.region_code || undefined;
        const city = data.city || undefined;
        const postalCode = data.postal || undefined;
        const fullAddress = formatFullAddress({ city, region, regionCode, postalCode, country });

        const result: GeoResult = {
          ip,
          country,
          countryCode: code,
          region,
          regionCode,
          city,
          postalCode,
          fullAddress: fullAddress || country,
        };
        setCachedGeo(ip, result);
        return result;
      }
    }
  } catch {
    // try next provider
  }

  // Tier 3: api.country.is (ultra-fast country fallback if detail providers fail)
  try {
    const res = await fetch(`https://api.country.is/${cleanIp}`, {
      headers: requestHeaders,
      signal: AbortSignal.timeout(3500),
    });
    if (res.ok) {
      const data = await res.json();
      if (data && data.country && data.country.length === 2) {
        const code = data.country.toUpperCase();
        let countryName = code;
        try {
          countryName = regionNames ? (regionNames.of(code) || code) : code;
        } catch { }
        const result: GeoResult = {
          ip,
          country: countryName,
          countryCode: code,
          fullAddress: countryName,
        };
        setCachedGeo(ip, result);
        return result;
      }
    }
  } catch {
    // try next provider
  }

  // Tier 4: CDN Country Header Fallback (Cloudflare / Vercel)
  if (cfCountry && cfCountry.length === 2 && cfCountry !== 'XX' && cfCountry !== 'T1') {
    let countryName = cfCountry;
    try {
      countryName = regionNames ? (regionNames.of(cfCountry.toUpperCase()) || cfCountry) : cfCountry;
    } catch { }
    const result: GeoResult = {
      ip,
      country: countryName,
      countryCode: cfCountry.toUpperCase(),
      fullAddress: countryName,
    };
    setCachedGeo(ip, result);
    return result;
  }

  // Tier 5: Browser Timezone Hint fallback
  const tzCountryCode = countryCodeFromTimeZone(timeZoneHint);
  if (tzCountryCode) {
    let countryName = tzCountryCode;
    try {
      countryName = regionNames ? (regionNames.of(tzCountryCode) || tzCountryCode) : tzCountryCode;
    } catch { }
    const result: GeoResult = {
      ip,
      country: countryName,
      countryCode: tzCountryCode,
      fullAddress: countryName,
    };
    setCachedGeo(ip, result);
    return result;
  }

  const fallback: GeoResult = {
    ip,
    country: 'Unknown',
    countryCode: 'UN',
    fullAddress: 'Unknown Location',
  };
  return fallback;
}
