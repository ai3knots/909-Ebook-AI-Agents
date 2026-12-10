'use client';

import React, { useState } from 'react';
import { ArrowDown, ArrowUp, Trash2 } from 'lucide-react';
import {
  FollowUpStep,
  MAX_FOLLOW_UP_DELAY_SECONDS,
  MAX_FOLLOW_UP_TEXT_LENGTH,
} from '@/lib/liveChatFollowUpSteps';
import type { CardStyles } from './cardStyles';

interface FollowUpStepRowProps {
  step: FollowUpStep;
  index: number;
  total: number;
  /** Send time counted from the start of the list, for the "at 16s" hint. */
  sendsAtSeconds: number | null;
  delayLabel: string;
  minDelay: number;
  styles: CardStyles;
  onChange: (next: FollowUpStep) => void;
  onMove: (direction: -1 | 1) => void;
  onRemove: () => void;
}

function parseOptions(raw: string): string[] {
  return raw.split(',').map((s) => s.trim()).filter(Boolean);
}

/** One follow-up message: on/off, delay, text, kind and optional quick-reply pills. */
export default function FollowUpStepRow({
  step,
  index,
  total,
  sendsAtSeconds,
  delayLabel,
  minDelay,
  styles,
  onChange,
  onMove,
  onRemove,
}: FollowUpStepRowProps) {
  // Raw text so a trailing comma can be typed; the parsed list goes to the config.
  const [optionsDraft, setOptionsDraft] = useState(step.options.join(', '));
  const { subBoxBg, inputCls, mutedText, headingText, ghostButton } = styles;
  const iconButton = `p-1.5 rounded-lg border transition-colors cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed ${ghostButton}`;

  return (
    <div className={`p-4 rounded-2xl border space-y-3 ${subBoxBg} ${step.enabled ? '' : 'opacity-60'}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-amber-500/15 text-amber-500 border border-amber-500/30">
            Step {index + 1}
          </span>
          {sendsAtSeconds !== null && (
            <span className={`text-[10px] font-mono ${mutedText}`}>sends at ~{sendsAtSeconds}s</span>
          )}
        </div>
        <div className="flex items-center gap-1.5">
          <label className="inline-flex items-center gap-1.5 text-[11px] font-bold cursor-pointer mr-1">
            <input
              type="checkbox"
              checked={step.enabled}
              onChange={(e) => onChange({ ...step, enabled: e.target.checked })}
              className="w-3.5 h-3.5 rounded accent-amber-500"
            />
            <span className={mutedText}>{step.enabled ? 'On' : 'Off'}</span>
          </label>
          <button type="button" aria-label="Move up" disabled={index === 0} onClick={() => onMove(-1)} className={iconButton}>
            <ArrowUp className="w-3.5 h-3.5" />
          </button>
          <button type="button" aria-label="Move down" disabled={index === total - 1} onClick={() => onMove(1)} className={iconButton}>
            <ArrowDown className="w-3.5 h-3.5" />
          </button>
          <button type="button" aria-label="Remove step" onClick={onRemove} className={`${iconButton} hover:text-red-500`}>
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-[auto_1fr] gap-3 items-start">
        <div>
          <label className={`block text-[11px] font-bold mb-1 ${mutedText}`}>{delayLabel}</label>
          <input
            type="number"
            min={minDelay}
            max={MAX_FOLLOW_UP_DELAY_SECONDS}
            value={step.delaySeconds}
            onChange={(e) => {
              const parsed = parseInt(e.target.value, 10);
              const clamped = Number.isNaN(parsed) ? minDelay : Math.min(Math.max(parsed, minDelay), MAX_FOLLOW_UP_DELAY_SECONDS);
              onChange({ ...step, delaySeconds: clamped });
            }}
            className={`w-24 px-3 py-1.5 rounded-xl border font-mono text-xs font-bold focus:outline-none ${inputCls}`}
          />
        </div>
        <div>
          <label className={`block text-[11px] font-bold mb-1 ${mutedText}`}>Message</label>
          <textarea
            rows={2}
            maxLength={MAX_FOLLOW_UP_TEXT_LENGTH}
            value={step.text}
            onChange={(e) => onChange({ ...step, text: e.target.value })}
            className={`w-full px-3 py-2 rounded-xl border text-xs leading-relaxed focus:outline-none resize-none ${inputCls}`}
          />
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <label className="inline-flex items-start gap-2 text-[11px] cursor-pointer">
          <input
            type="checkbox"
            checked={step.kind === 'contact_ask'}
            onChange={(e) => onChange({ ...step, kind: e.target.checked ? 'contact_ask' : 'message' })}
            className="w-3.5 h-3.5 mt-0.5 rounded accent-amber-500"
          />
          <span>
            <span className={`font-bold ${headingText}`}>Asks for contact details</span>
            <span className={`block ${mutedText}`}>Skipped once the visitor&apos;s phone or email is saved.</span>
          </span>
        </label>
        <div>
          <label className={`block text-[11px] font-bold mb-1 ${mutedText}`}>Quick-reply pills (comma-separated, optional)</label>
          <input
            type="text"
            value={optionsDraft}
            placeholder="e.g. Yes, Not right now"
            onChange={(e) => {
              setOptionsDraft(e.target.value);
              onChange({ ...step, options: parseOptions(e.target.value) });
            }}
            className={`w-full px-3 py-1.5 rounded-xl border text-xs focus:outline-none ${inputCls}`}
          />
        </div>
      </div>
    </div>
  );
}
