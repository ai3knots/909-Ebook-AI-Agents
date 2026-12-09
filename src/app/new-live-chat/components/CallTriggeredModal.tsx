'use client';

import React, { useEffect, useRef, useState } from 'react';
import { PhoneCall, X, ExternalLink, Sparkles, BookOpen } from 'lucide-react';

export interface CallTriggeredAlertData {
  isOpen: boolean;
  authorName?: string;
  phoneNumber?: string;
  advisorName?: string;
  bookTopic?: string;
  timestamp?: string;
  sessionId?: string;
  chatId?: string;
}

interface CallTriggeredModalProps {
  alert: CallTriggeredAlertData | null;
  onClose: () => void;
  onOpenDrawer?: (sessionId: string) => void;
}

const TOTAL_COUNTDOWN_SECONDS = 3;

export default function CallTriggeredModal({
  alert,
  onClose,
  onOpenDrawer,
}: CallTriggeredModalProps) {
  const [secondsRemaining, setSecondsRemaining] = useState<number>(TOTAL_COUNTDOWN_SECONDS);

  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!alert || !alert.isOpen) {
      setSecondsRemaining(TOTAL_COUNTDOWN_SECONDS);
      return;
    }

    let remaining = TOTAL_COUNTDOWN_SECONDS;
    setSecondsRemaining(TOTAL_COUNTDOWN_SECONDS);

    const interval = setInterval(() => {
      remaining = Math.max(0, remaining - 1);
      setSecondsRemaining(remaining);
      if (remaining <= 0) {
        clearInterval(interval);
        setTimeout(() => onCloseRef.current(), 0);
      }
    }, 1000);

    return () => clearInterval(interval);
  }, [alert?.isOpen, alert?.sessionId, alert?.timestamp]);

  if (!alert || !alert.isOpen) return null;

  const progressPercent = ((TOTAL_COUNTDOWN_SECONDS - secondsRemaining) / TOTAL_COUNTDOWN_SECONDS) * 100;

  return (
    <div className="fixed top-4 right-4 z-[65] pointer-events-none flex justify-end w-[calc(100%-2rem)] max-w-sm animate-in slide-in-from-right-4 fade-in duration-200">
      <div
        className="pointer-events-auto w-full bg-white rounded-2xl shadow-2xl border-2 border-emerald-300 overflow-hidden"
      >
        {/* Progress bar */}
        <div className="w-full bg-emerald-100 h-1.5 overflow-hidden">
          <div
            className="bg-emerald-500 h-full transition-all duration-1000 ease-linear"
            style={{ width: `${100 - progressPercent}%` }}
          />
        </div>

        <div className="p-6 space-y-4">
          {/* Header */}
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="relative">
                <div className="w-12 h-12 rounded-2xl bg-emerald-100 text-emerald-600 flex items-center justify-center shrink-0 shadow-inner">
                  <PhoneCall className="w-6 h-6 animate-pulse" />
                </div>
                <span className="absolute -top-1 -right-1 flex h-3.5 w-3.5">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                  <span className="relative inline-flex rounded-full h-3.5 w-3.5 bg-emerald-500" />
                </span>
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-base font-bold text-slate-900">
                    Automated Call Triggered!
                  </h3>
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 uppercase tracking-wide">
                    Live Dispatched
                  </span>
                </div>
                <p className="text-xs text-slate-500 mt-0.5">
                  Voice Gateway dialed the author line in real time.
                </p>
              </div>
            </div>

            <button
              onClick={onClose}
              className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors"
              title="Close modal"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Details Card */}
          <div className="p-4 rounded-2xl bg-gradient-to-br from-emerald-50/60 to-slate-50 border border-emerald-100 space-y-2.5 text-xs">
            <div className="flex items-center justify-between">
              <span className="text-slate-500 font-medium">Author Name:</span>
              <span className="font-bold text-slate-900 text-sm">
                {alert.authorName || 'First-Time Author'}
              </span>
            </div>

            <div className="flex items-center justify-between">
              <span className="text-slate-500 font-medium">Phone Number:</span>
              <span className="font-mono font-bold text-emerald-700 text-sm bg-emerald-100/70 px-2.5 py-0.5 rounded-lg border border-emerald-200">
                {alert.phoneNumber || 'Not captured'}
              </span>
            </div>

            <div className="flex items-center justify-between">
              <span className="text-slate-500 font-medium">Assigned Advisor:</span>
              <span className="font-semibold text-slate-800 flex items-center gap-1">
                <Sparkles className="w-3.5 h-3.5 text-amber-500" />
                {alert.advisorName || 'Alex / Isabelle (Voice Agent)'}
              </span>
            </div>

            {alert.bookTopic && (
              <div className="flex items-start justify-between gap-2 pt-1 border-t border-emerald-100/60">
                <span className="text-slate-500 font-medium flex items-center gap-1 shrink-0">
                  <BookOpen className="w-3.5 h-3.5 text-slate-400" /> Book Topic:
                </span>
                <span className="font-medium text-slate-700 text-right line-clamp-2">
                  {alert.bookTopic}
                </span>
              </div>
            )}
          </div>

          {/* Footer Controls */}
          <div className="flex items-center justify-between pt-2">
            <span className="text-[11px] text-slate-400 italic">
              {`Closing automatically in ${secondsRemaining}s...`}
            </span>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-3.5 py-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-xl transition-colors border border-slate-200"
              >
                Dismiss
              </button>

              {alert.sessionId && onOpenDrawer && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenDrawer(alert.sessionId!);
                  }}
                  className="px-4 py-1.5 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 active:scale-95 rounded-xl transition-all shadow-sm shadow-emerald-500/30 flex items-center gap-1.5"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  View Chat & Call
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

