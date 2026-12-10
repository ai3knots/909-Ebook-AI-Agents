'use client';

import { useCallback, useEffect, useRef } from 'react';
import {
  DEFAULT_LIVE_CHAT_SEQUENCE_CONFIG,
  LiveChatSequenceConfig,
  formatSequenceMessageText,
} from '@/lib/liveChatSequenceConfig';
import {
  FollowUpList,
  FollowUpStep,
  MIN_POST_SILENCE_SECONDS,
  enabledSteps,
} from '@/lib/liveChatFollowUpSteps';

/** What the server did with a follow-up: sent it, refused the series, or skipped just this step. */
export type FollowUpDispatchResult = 'sent' | 'blocked' | 'skipped';

export interface FollowUpDispatchParams {
  text: string;
  list: FollowUpList;
  index: number;
  step: FollowUpStep;
  options?: string[];
}

interface UseInactivityEscalationOptions {
  isOpen: boolean;
  inline: boolean;
  hasUserTyping: boolean;
  hasUserInteracted: boolean;
  isSuppressed: boolean;
  sequenceConfig?: LiveChatSequenceConfig;
  advisorName?: string;
  shouldSuppress?: () => boolean;
  onDispatchStep: (params: FollowUpDispatchParams) => Promise<FollowUpDispatchResult>;
  onTypingChange?: (typing: boolean) => void;
}

interface PendingStep {
  list: FollowUpList;
  index: number;
}

const TYPING_INDICATOR_MS = 700;

function stepsFor(cfg: LiveChatSequenceConfig, list: FollowUpList): FollowUpStep[] {
  return enabledSteps(list === 'pre' ? cfg.preInteraction : cfg.postInteraction);
}

function stepDelayMs(list: FollowUpList, index: number, step: FollowUpStep): number {
  const min = list === 'post' && index === 0 ? MIN_POST_SILENCE_SECONDS : 0;
  return Math.max(step.delaySeconds, min) * 1000;
}

/**
 * Runs the follow-up lists from the live chat settings:
 *  - pre-interaction: after the opening bubble, each step fires its delay after the previous one,
 *    until the visitor replies;
 *  - post-interaction: once the visitor has replied and the chat goes quiet, the steps run the
 *    same way; a new reply restarts them from step 1. The server caps how often that may happen.
 * Every step waits while the visitor is typing and stops on human takeover.
 */
export function useInactivityEscalation({
  hasUserTyping,
  hasUserInteracted,
  isSuppressed,
  sequenceConfig,
  advisorName,
  shouldSuppress,
  onDispatchStep,
  onTypingChange,
}: UseInactivityEscalationOptions) {
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const subTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingRef = useRef<PendingStep | null>(null);
  const isSuppressedRef = useRef(isSuppressed);
  const shouldSuppressRef = useRef(shouldSuppress);
  const hasUserTypingRef = useRef(hasUserTyping);
  const hasUserInteractedRef = useRef(hasUserInteracted);
  const configRef = useRef<LiveChatSequenceConfig>(sequenceConfig || DEFAULT_LIVE_CHAT_SEQUENCE_CONFIG);
  const advisorNameRef = useRef(advisorName || 'Alex');
  const dispatchRef = useRef(onDispatchStep);
  const typingChangeRef = useRef(onTypingChange);

  isSuppressedRef.current = isSuppressed;
  shouldSuppressRef.current = shouldSuppress;
  hasUserTypingRef.current = hasUserTyping;
  hasUserInteractedRef.current = hasUserInteracted;
  configRef.current = sequenceConfig || DEFAULT_LIVE_CHAT_SEQUENCE_CONFIG;
  advisorNameRef.current = advisorName || 'Alex';
  dispatchRef.current = onDispatchStep;
  typingChangeRef.current = onTypingChange;

  const isBlockedNow = () =>
    Boolean(isSuppressedRef.current || shouldSuppressRef.current?.() || hasUserTypingRef.current);

  /** Pre steps only before the first reply, post steps only after it. */
  const isListStillValid = (list: FollowUpList) =>
    list === 'pre' ? !hasUserInteractedRef.current : hasUserInteractedRef.current;

  const clearTimers = useCallback(() => {
    if (timerRef.current) clearTimeout(timerRef.current);
    if (subTimerRef.current) {
      // A follow-up was showing its typing dots: hide them, it will not be sent now.
      clearTimeout(subTimerRef.current);
      typingChangeRef.current?.(false);
    }
    timerRef.current = null;
    subTimerRef.current = null;
  }, []);

  const resetChain = useCallback(() => {
    clearTimers();
    pendingRef.current = null;
  }, [clearTimers]);

  const scheduleRef = useRef<(list: FollowUpList, index: number) => void>(() => {});

  const sendStep = useCallback(async (list: FollowUpList, index: number, step: FollowUpStep) => {
    if (isBlockedNow() || !isListStillValid(list)) return;
    const result = await dispatchRef.current({
      text: formatSequenceMessageText(step.text, advisorNameRef.current),
      list,
      index,
      step,
      options: step.options.length > 0 ? step.options : undefined,
    });
    if (result === 'blocked') {
      pendingRef.current = null;
      return;
    }
    scheduleRef.current(list, index + 1);
  }, []);

  const deliver = useCallback(
    (list: FollowUpList, index: number) => {
      const step = stepsFor(configRef.current, list)[index];
      if (!step || isBlockedNow() || !isListStillValid(list)) return;
      typingChangeRef.current?.(true);
      subTimerRef.current = setTimeout(() => {
        typingChangeRef.current?.(false);
        void sendStep(list, index, step);
      }, TYPING_INDICATOR_MS);
    },
    [sendStep]
  );

  scheduleRef.current = (list: FollowUpList, index: number) => {
    clearTimers();
    const step = stepsFor(configRef.current, list)[index];
    if (!step || isSuppressedRef.current || shouldSuppressRef.current?.()) {
      pendingRef.current = null;
      return;
    }
    pendingRef.current = { list, index };
    timerRef.current = setTimeout(() => deliver(list, index), stepDelayMs(list, index, step));
  };

  /** Called after the opening bubble and after every bot reply: picks the list that applies. */
  const startChainFromFirstMessage = useCallback(() => {
    resetChain();
    scheduleRef.current(hasUserInteractedRef.current ? 'post' : 'pre', 0);
  }, [resetChain]);

  // Typing pauses the pending step; when the box clears without a send, the same step restarts.
  useEffect(() => {
    if (hasUserTyping) {
      clearTimers();
      return;
    }
    const pending = pendingRef.current;
    if (pending && !timerRef.current && !isSuppressed) {
      scheduleRef.current(pending.list, pending.index);
    }
  }, [hasUserTyping, isSuppressed, clearTimers]);

  useEffect(() => () => clearTimers(), [clearTimers]);

  return {
    startChainFromFirstMessage,
    resetEscalationChain: resetChain,
  };
}
