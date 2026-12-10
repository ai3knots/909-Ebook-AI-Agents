'use client';

import React from 'react';
import { Plus } from 'lucide-react';
import {
  FollowUpList,
  FollowUpStep,
  MAX_FOLLOW_UP_STEPS,
  MIN_POST_SILENCE_SECONDS,
  newFollowUpStepId,
} from '@/lib/liveChatFollowUpSteps';
import FollowUpStepRow from './FollowUpStepRow';
import type { CardStyles } from './cardStyles';

interface FollowUpStepsEditorProps {
  list: FollowUpList;
  title: string;
  description: string;
  steps: FollowUpStep[];
  styles: CardStyles;
  onChange: (next: FollowUpStep[]) => void;
}

/** Send time of each step from the start of its list; null for switched-off steps. */
function sendTimes(steps: FollowUpStep[]): Array<number | null> {
  let t = 0;
  return steps.map((s) => (s.enabled ? (t += s.delaySeconds) : null));
}

function delayLabelFor(list: FollowUpList, index: number): string {
  if (list === 'post' && index === 0) return 'Seconds of silence';
  return index === 0 ? 'Seconds after the greeting' : 'Seconds after previous';
}

/** Repeater for one follow-up list: add, remove, reorder and edit steps. */
export default function FollowUpStepsEditor({ list, title, description, steps, styles, onChange }: FollowUpStepsEditorProps) {
  const times = sendTimes(steps);
  const timeline = times.filter((t): t is number => t !== null);

  const replaceAt = (index: number, next: FollowUpStep) =>
    onChange(steps.map((s, i) => (i === index ? next : s)));

  const move = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= steps.length) return;
    const next = [...steps];
    [next[index], next[target]] = [next[target], next[index]];
    onChange(next);
  };

  const addStep = () => {
    if (steps.length >= MAX_FOLLOW_UP_STEPS) return;
    onChange([
      ...steps,
      { id: newFollowUpStepId(list), enabled: true, delaySeconds: 20, text: '', options: [], kind: 'message' },
    ]);
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h3 className={`text-xs font-extrabold uppercase tracking-wider text-amber-500`}>{title}</h3>
          <p className={`text-[11px] mt-0.5 ${styles.mutedText}`}>{description}</p>
        </div>
        <span className={`text-[11px] font-mono ${styles.mutedText}`}>
          {timeline.length > 0 ? `Timeline: ${timeline.map((t) => `${t}s`).join(' → ')}` : 'No steps on'}
        </span>
      </div>

      {steps.length === 0 && (
        <p className={`text-xs italic ${styles.mutedText}`}>No follow-ups: nothing is sent here.</p>
      )}

      {steps.map((step, index) => (
        <FollowUpStepRow
          key={step.id}
          step={step}
          index={index}
          total={steps.length}
          sendsAtSeconds={times[index]}
          delayLabel={delayLabelFor(list, index)}
          minDelay={list === 'post' && index === 0 ? MIN_POST_SILENCE_SECONDS : 0}
          styles={styles}
          onChange={(next) => replaceAt(index, next)}
          onMove={(direction) => move(index, direction)}
          onRemove={() => onChange(steps.filter((_, i) => i !== index))}
        />
      ))}

      <button
        type="button"
        onClick={addStep}
        disabled={steps.length >= MAX_FOLLOW_UP_STEPS}
        className={`px-3 py-1.5 rounded-xl border text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${styles.ghostButton}`}
      >
        <Plus className="w-3.5 h-3.5" />
        <span>
          Add follow-up ({steps.length}/{MAX_FOLLOW_UP_STEPS})
        </span>
      </button>
    </div>
  );
}
