'use client';

import React, { useState } from 'react';
import { getCountryFlagEmoji } from '@/lib/geoIp';

/**
 * Renders a real country flag image (PNG via flagcdn.com) so Windows Chrome/Edge
 * displays actual colorful flags instead of two-letter regional indicator text ("US", "PK").
 */
export default function CountryFlag({
  countryCode,
  countryName,
  className = 'w-4 h-3',
}: {
  countryCode?: string;
  countryName?: string;
  className?: string;
}) {
  const [imgError, setImgError] = useState(false);
  const code = (countryCode || '').trim().toLowerCase();
  const isTwoLetterIso = /^[a-z]{2}$/.test(code);

  if (!isTwoLetterIso || imgError) {
    return (
      <span className="text-xs leading-none" title={countryName || countryCode || 'Unknown'}>
        {getCountryFlagEmoji(countryCode || countryName)}
      </span>
    );
  }

  return (
    <img
      src={`https://flagcdn.com/w40/${code}.png`}
      srcSet={`https://flagcdn.com/w80/${code}.png 2x`}
      alt={countryName || countryCode || 'Flag'}
      title={countryName || countryCode?.toUpperCase()}
      onError={() => setImgError(true)}
      className={`${className} object-cover rounded-[2px] shadow-2xs shrink-0 inline-block border border-black/10`}
      loading="lazy"
    />
  );
}

