'use client';

import { useCallback, useEffect, useRef } from 'react';
import {
  DEFAULT_LIVE_CHAT_SEQUENCE_CONFIG,
  LiveChatSequenceConfig,
  formatSequenceMessageText,
} from '@/lib/liveChatSequenceConfig';
import { CheckInHistoryMessage, canSendSilenceCheckIn } from '@/lib/liveChatCheckInRules';

export const STEP_1_DELAY_MS = 40_000;
export const STEP_2_DELAY_MS = 4_000;
export const POST_INTERACTION_DELAY_MS = 120_000;

export const INACTIVITY_STEP_1_TEXT = DEFAULT_LIVE_CHAT_SEQUENCE_CONFIG.secondMessage.text;
export const INACTIVITY_STEP_2_TEXT = DEFAULT_LIVE_CHAT_SEQUENCE_CONFIG.thirdMessage.text;
export const INACTIVITY_STEP_3_OPTIONS = DEFAULT_LIVE_CHAT_SEQUENCE_CONFIG.thirdMessage.options;

interface UseInactivityEscalationOptions {
  isOpen: boolean;
  inline: boolean;
  hasUserTyping: boolean;
  hasUserInteracted: boolean;
  isSuppressed: boolean;
  sequenceConfig?: LiveChatSequenceConfig;
  advisorName?: string;
  shouldSuppress?: () => boolean;
  getMessages: () => CheckInHistoryMessage[];
  onDispatchStep: (params: {
    text: string;
    step: 1 | 2 | 3;
    options?: string[];
  }) => Promise<void>;
  onTypingChange?: (typing: boolean) => void;
}

/**
 * Manages configurable visitor nudge & post-interaction silence timers:
 *  - Before visitor interacts:
 *      Step 2 (Message 2) fires after `sequenceConfig.secondMessage.delaySeconds` (default 40s)
 *      Step 3 (Message 3) fires after `sequenceConfig.thirdMessage.delaySeconds` (default 4s)
 *  - After visitor interacts:
 *      Silent check-in fires after `sequenceConfig.postInteractionInactivitySeconds` (default 120s)
 */
export function useInactivityEscalation({
  isOpen,
  inline,
  hasUserTyping,
  hasUserInteracted,
  isSuppressed,
  sequenceConfig,
  advisorName,
  shouldSuppress,
  getMessages,
  onDispatchStep,
  onTypingChange,
}: UseInactivityEscalationOptions) {
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const subTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // phase: 'idle' | 'awaiting_msg2' | 'awaiting_msg3' | 'completed_prechat' | 'awaiting_checkin' | 'done_checkin'
  const phaseRef = useRef<
    'idle' | 'awaiting_msg2' | 'awaiting_msg3' | 'completed_prechat' | 'awaiting_checkin' | 'done_checkin'
  >('idle');
  const isSuppressedRef = useRef<boolean>(isSuppressed);
  const shouldSuppressRef = useRef(shouldSuppress);
  const hasUserTypingRef = useRef<boolean>(hasUserTyping);
  const hasUserInteractedRef = useRef<boolean>(hasUserInteracted);
  const sequenceConfigRef = useRef<LiveChatSequenceConfig>(
    sequenceConfig || DEFAULT_LIVE_CHAT_SEQUENCE_CONFIG
  );
  const advisorNameRef = useRef<string>(advisorName || 'Alex');
  const getMessagesRef = useRef(getMessages);

  isSuppressedRef.current = isSuppressed;
  shouldSuppressRef.current = shouldSuppress;
  hasUserTypingRef.current = hasUserTyping;
  hasUserInteractedRef.current = hasUserInteracted;
  sequenceConfigRef.current = sequenceConfig || DEFAULT_LIVE_CHAT_SEQUENCE_CONFIG;
  advisorNameRef.current = advisorName || 'Alex';
  getMessagesRef.current = getMessages;

  // Keep isOpen/inline referenced cleanly for hook callers
  void isOpen;
  void inline;

  const isCurrentlySuppressed = () =>
    Boolean(isSuppressedRef.current || shouldSuppressRef.current?.());

  const clearTimers = useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    if (subTimerRef.current) {
      clearTimeout(subTimerRef.current);
      subTimerRef.current = null;
    }
  }, []);

  const resetChain = useCallback(() => {
    clearTimers();
    phaseRef.current = 'idle';
  }, [clearTimers]);

  const schedulePhaseRef = useRef<
    (phase: 'awaiting_msg2' | 'awaiting_msg3' | 'awaiting_checkin', delayMs: number) => void
  >(() => {});

  const deliverWithTyping = useCallback(
    (typingMs: number, fn: () => Promise<void>) => {
      if (isCurrentlySuppressed() || hasUserTypingRef.current) return;
      if (typingMs <= 0) {
        void fn();
        return;
      }
      onTypingChange?.(true);
      subTimerRef.current = setTimeout(async () => {
        onTypingChange?.(false);
        if (isCurrentlySuppressed() || hasUserTypingRef.current) return;
        await fn();
      }, typingMs);
    },
    [onTypingChange]
  );

  const deliverPhase = useCallback(
    async (phase: 'awaiting_msg2' | 'awaiting_msg3' | 'awaiting_checkin') => {
      if (isCurrentlySuppressed() || hasUserTypingRef.current) return;
      const cfg = sequenceConfigRef.current;
      const resolvedAdvisorName = advisorNameRef.current;

      if (phase === 'awaiting_msg2') {
        if (hasUserInteractedRef.current) return;
        const msg2 = cfg.secondMessage;
        if (msg2.enabled && msg2.text.trim()) {
          deliverWithTyping(650, async () => {
            if (hasUserInteractedRef.current) return;
            await onDispatchStep({
              text: formatSequenceMessageText(msg2.text, resolvedAdvisorName),
              step: 2,
              options: msg2.options.length > 0 ? msg2.options : undefined,
            });
            if (cfg.thirdMessage.enabled && cfg.thirdMessage.text.trim() && !hasUserInteractedRef.current) {
              schedulePhaseRef.current('awaiting_msg3', Math.max(cfg.thirdMessage.delaySeconds, 0) * 1000);
            } else {
              phaseRef.current = 'completed_prechat';
            }
          });
        } else if (cfg.thirdMessage.enabled && cfg.thirdMessage.text.trim()) {
          schedulePhaseRef.current('awaiting_msg3', Math.max(cfg.thirdMessage.delaySeconds, 0) * 1000);
        } else {
          phaseRef.current = 'completed_prechat';
        }
        return;
      }

      if (phase === 'awaiting_msg3') {
        if (hasUserInteractedRef.current) return;
        const msg3 = cfg.thirdMessage;
        if (msg3.enabled && msg3.text.trim()) {
          deliverWithTyping(650, async () => {
            if (hasUserInteractedRef.current) return;
            phaseRef.current = 'completed_prechat';
            await onDispatchStep({
              text: formatSequenceMessageText(msg3.text, resolvedAdvisorName),
              step: 3,
              options: msg3.options.length > 0 ? msg3.options : undefined,
            });
          });
        } else {
          phaseRef.current = 'completed_prechat';
        }
        return;
      }

      if (phase === 'awaiting_checkin') {
        if (!hasUserInteractedRef.current) return;
        const checkInText = formatSequenceMessageText(
          cfg.postInteractionCheckInText || 'Are we still connected?',
          resolvedAdvisorName
        );
        if (!canSendSilenceCheckIn(getMessagesRef.current(), checkInText, cfg.maxSilenceCheckIns)) {
          phaseRef.current = 'done_checkin';
          return;
        }
        deliverWithTyping(800, async () => {
          phaseRef.current = 'done_checkin';
          await onDispatchStep({
            text: checkInText,
            step: 1,
          });
        });
      }
    },
    [deliverWithTyping, onDispatchStep]
  );

  schedulePhaseRef.current = (
    phase: 'awaiting_msg2' | 'awaiting_msg3' | 'awaiting_checkin',
    delayMs: number
  ) => {
    clearTimers();
    if (isCurrentlySuppressed()) return;
    phaseRef.current = phase;
    timerRef.current = setTimeout(() => {
      void deliverPhase(phase);
    }, Math.max(delayMs, 0));
  };

  /**
   * Starts either the un-replied onboarding sequence (Message 2 after 40s -> Message 3 after 4s)
   * OR the post-interaction silence check-in (if visitor has already interacted).
   */
  const startChainFromFirstMessage = useCallback(() => {
    resetChain();
    if (isCurrentlySuppressed()) return;
    const cfg = sequenceConfigRef.current;

    if (!hasUserInteractedRef.current) {
      if (cfg.secondMessage.enabled && cfg.secondMessage.text.trim()) {
        schedulePhaseRef.current(
          'awaiting_msg2',
          Math.max(cfg.secondMessage.delaySeconds, 0) * 1000
        );
      } else if (cfg.thirdMessage.enabled && cfg.thirdMessage.text.trim()) {
        schedulePhaseRef.current(
          'awaiting_msg3',
          Math.max(cfg.thirdMessage.delaySeconds, 0) * 1000
        );
      } else {
        phaseRef.current = 'completed_prechat';
      }
      return;
    }

    const silenceMs = Math.max(cfg.postInteractionInactivitySeconds || 120, 15) * 1000;
    schedulePhaseRef.current('awaiting_checkin', silenceMs);
  }, [resetChain]);

  // Pause timers while visitor is actively typing; resume pending step if input clears without sending
  useEffect(() => {
    const currentPhase = phaseRef.current;
    if (hasUserTyping) {
      clearTimers();
    } else if (
      !isSuppressed &&
      !timerRef.current &&
      (currentPhase === 'awaiting_msg2' ||
        currentPhase === 'awaiting_msg3' ||
        currentPhase === 'awaiting_checkin')
    ) {
      const cfg = sequenceConfigRef.current;
      const delayMs =
        currentPhase === 'awaiting_msg2'
          ? Math.max(cfg.secondMessage.delaySeconds, 0) * 1000
          : currentPhase === 'awaiting_msg3'
            ? Math.max(cfg.thirdMessage.delaySeconds, 0) * 1000
            : Math.max(cfg.postInteractionInactivitySeconds || 120, 15) * 1000;
      schedulePhaseRef.current(currentPhase, delayMs);
    }
  }, [hasUserTyping, isSuppressed, clearTimers]);

  useEffect(() => {
    return () => clearTimers();
  }, [clearTimers]);

  return {
    startChainFromFirstMessage,
    resetEscalationChain: resetChain,
  };
}
