import React from 'react';
import { getInitials } from '@/lib/shared/format';

export type AvatarSize = 'xs' | 'sm' | 'md' | 'lg';

export interface AvatarProps {
  name?: string | null;
  src?: string | null;
  size?: AvatarSize;
  className?: string;
}

const SIZE_CLASSES: Record<AvatarSize, string> = {
  xs: 'w-7 h-7 text-[10px]',
  sm: 'w-9 h-9 text-xs',
  md: 'w-11 h-11 text-sm',
  lg: 'w-14 h-14 text-xl',
};

/** Standardized profile avatar (renders photo if available, else amber gradient initials). */
export default function Avatar({ name, src, size = 'sm', className = '' }: AvatarProps) {
  const sizeCls = SIZE_CLASSES[size];

  if (src) {
    return (
      <img
        src={src}
        alt={name || 'Avatar'}
        className={`${sizeCls} rounded-full object-cover ring-2 ring-slate-100 shadow-xs shrink-0 ${className}`}
      />
    );
  }

  return (
    <div
      className={`${sizeCls} rounded-full bg-gradient-to-br from-amber-500 to-orange-600 flex items-center justify-center text-white font-black shadow-xs shrink-0 ${className}`}
    >
      {getInitials(name, 'A')}
    </div>
  );
}
