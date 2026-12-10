'use client';

import React from 'react';
import { SILENCE_CHECKINS_UPPER_LIMIT } from '@/lib/liveChatCheckInRules';

interface MaxCheckInsFieldProps {
  value: number;
  onChange: (next: number) => void;
  inputCls: string;
  mutedText: string;
}

/** How many quiet spells per chat may start the post-interaction follow-ups. */
export default function MaxCheckInsField({ value, onChange, inputCls, mutedText }: MaxCheckInsFieldProps) {
  return (
    <div>
      <label className={`block text-[11px] font-bold mb-1 ${mutedText}`}>
        Quiet spells per chat (after-reply follow-ups)
      </label>
      <input
        type="number"
        min={0}
        max={SILENCE_CHECKINS_UPPER_LIMIT}
        value={value}
        onChange={(e) => {
          const parsed = parseInt(e.target.value, 10);
          onChange(Number.isNaN(parsed) ? 0 : Math.min(Math.max(parsed, 0), SILENCE_CHECKINS_UPPER_LIMIT));
        }}
        className={`w-24 px-3 py-1.5 rounded-xl border font-mono text-xs font-bold focus:outline-none ${inputCls}`}
      />
      <p className={`text-[10px] mt-1 ${mutedText}`}>
        Default 5, 0 turns the after-reply follow-ups off. A new spell starts only after the visitor replied again.
      </p>
    </div>
  );
}
