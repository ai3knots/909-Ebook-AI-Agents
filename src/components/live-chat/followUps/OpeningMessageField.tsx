'use client';

import React from 'react';
import type { StaticSequenceStepConfig } from '@/lib/liveChatSequenceConfig';
import type { CardStyles } from './cardStyles';

interface OpeningMessageFieldProps {
  value: StaticSequenceStepConfig;
  styles: CardStyles;
  onChange: (next: StaticSequenceStepConfig) => void;
}

/** The greeting bubble sent when the chat opens. */
export default function OpeningMessageField({ value, styles, onChange }: OpeningMessageFieldProps) {
  const { subBoxBg, inputCls, mutedText } = styles;
  return (
    <div className="space-y-3">
      <div>
        <h3 className="text-xs font-extrabold uppercase tracking-wider text-amber-500">Opening message</h3>
        <p className={`text-[11px] mt-0.5 ${mutedText}`}>The first bubble, sent as soon as the chat opens.</p>
      </div>
      <div className={`p-4 rounded-2xl border space-y-3 ${subBoxBg} ${value.enabled ? '' : 'opacity-60'}`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label className="inline-flex items-center gap-1.5 text-[11px] font-bold cursor-pointer">
            <input
              type="checkbox"
              checked={value.enabled}
              onChange={(e) => onChange({ ...value, enabled: e.target.checked })}
              className="w-3.5 h-3.5 rounded accent-amber-500"
            />
            <span className={mutedText}>{value.enabled ? 'On' : 'Off'}</span>
          </label>
          <label className={`inline-flex items-center gap-2 text-[11px] font-bold ${mutedText}`}>
            Delay (s)
            <input
              type="number"
              min={0}
              max={600}
              value={value.delaySeconds}
              onChange={(e) => {
                const parsed = parseInt(e.target.value, 10);
                onChange({ ...value, delaySeconds: Number.isNaN(parsed) ? 0 : Math.min(Math.max(parsed, 0), 600) });
              }}
              className={`w-20 px-3 py-1.5 rounded-xl border font-mono text-xs font-bold focus:outline-none ${inputCls}`}
            />
          </label>
        </div>
        <textarea
          rows={2}
          value={value.text}
          onChange={(e) => onChange({ ...value, text: e.target.value })}
          className={`w-full px-3 py-2 rounded-xl border text-xs leading-relaxed focus:outline-none resize-none ${inputCls}`}
        />
      </div>
    </div>
  );
}
