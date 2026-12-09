'use client';

import React, { useEffect, useRef, useState } from 'react';
import { MessageCircle, RotateCcw, Sparkles, X, ArrowRight } from 'lucide-react';
import CountryFlag from './CountryFlag';

export interface LiveCenterAlertData {
  id: string;
  kind: 'chat_started' | 'chat_returned';
  sessionId: string;
  chatId?: string;
  leadId?: string;
  visitorName: string;
  country?: string;
  countryCode?: string;
  city?: string;
  domain?: string;
  previewText?: string;
  timestamp: string;
}

interface LiveActivityCenterToastProps {
  alert: LiveCenterAlertData | null;
  onClose: () => void;
  onOpenChat: (alert: LiveCenterAlertData) => void;
}

const DISPLAY_DURATION_MS = 3000;
const TICK_MS = 50;

export default function LiveActivityCenterToast({
  alert,
  onClose,
  onOpenChat,
}: LiveActivityCenterToastProps) {
  const [remainingMs, setRemainingMs] = useState<number>(DISPLAY_DURATION_MS);

  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  // Depend strictly on alert?.id so parent 1s clock ticks never reset the 3.0s timer loop
  useEffect(() => {
    if (!alert?.id) {
      setRemainingMs(DISPLAY_DURATION_MS);
      return;
    }

    let currentRemaining = DISPLAY_DURATION_MS;
    setRemainingMs(DISPLAY_DURATION_MS);

    const interval = setInterval(() => {
      currentRemaining = Math.max(0, currentRemaining - TICK_MS);
      setRemainingMs(currentRemaining);
      if (currentRemaining <= 0) {
        clearInterval(interval);
        setTimeout(() => onCloseRef.current(), 0);
      }
    }, TICK_MS);

    return () => clearInterval(interval);
  }, [alert?.id]);

  if (!alert) return null;

  const progressPercent = Math.max(0, Math.min(100, (remainingMs / DISPLAY_DURATION_MS) * 100));
  const isReturned = alert.kind === 'chat_returned';

  return (
    <div className="fixed top-4 right-4 z-[60] pointer-events-none flex justify-end w-[calc(100%-2rem)] max-w-sm">
      <div
        className={`pointer-events-auto w-full bg-white rounded-2xl shadow-xl border-2 overflow-hidden animate-in slide-in-from-right-4 fade-in duration-150 ${
          isReturned ? 'border-indigo-400' : 'border-emerald-400'
        }`}
      >
        {/* 3-Second Live Countdown Bar */}
        <div className={`w-full h-1.5 overflow-hidden ${isReturned ? 'bg-indigo-100' : 'bg-emerald-100'}`}>
          <div
            className={`h-full transition-all duration-75 ease-linear ${
              isReturned ? 'bg-indigo-500' : 'bg-emerald-500'
            }`}
            style={{ width: `${progressPercent}%` }}
          />
        </div>

        <div className="p-5 space-y-3.5">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div
                className={`relative w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 ${
                  isReturned
                    ? 'bg-indigo-100 text-indigo-600'
                    : 'bg-emerald-100 text-emerald-600'
                }`}
              >
                {isReturned ? (
                  <RotateCcw className="w-5 h-5 animate-pulse" />
                ) : (
                  <MessageCircle className="w-5 h-5 animate-pulse" />
                )}
                <span className="absolute -top-1 -right-1 flex h-3 w-3">
                  <span
                    className={`animate-ping absolute inline-flex h-full w-full rounded-full opacity-75 ${
                      isReturned ? 'bg-indigo-400' : 'bg-emerald-400'
                    }`}
                  />
                  <span
                    className={`relative inline-flex rounded-full h-3 w-3 ${
                      isReturned ? 'bg-indigo-500' : 'bg-emerald-500'
                    }`}
                  />
                </span>
              </div>

              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wide inline-flex items-center gap-1 ${
                      isReturned
                        ? 'bg-indigo-100 text-indigo-800'
                        : 'bg-emerald-100 text-emerald-800'
                    }`}
                  >
                    <Sparkles className="w-2.5 h-2.5" />
                    <span>{isReturned ? 'Author Returned on Chat' : 'Chat Started'}</span>
                  </span>
                  <span className="text-[10px] font-mono text-slate-400">
                    {(remainingMs / 1000).toFixed(1)}s
                  </span>
                </div>
                <h4 className="text-sm font-extrabold text-slate-900 truncate mt-1">
                  {alert.visitorName}
                </h4>
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
              title="Dismiss notification"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-600">
            {(alert.country || alert.countryCode || alert.city) && (
              <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-slate-100 border border-slate-200 font-semibold">
                <CountryFlag
                  countryCode={alert.countryCode || alert.country}
                  countryName={alert.country}
                />
                <span>
                  {[alert.city, alert.country].filter(Boolean).join(', ')}
                </span>
              </span>
            )}
            {alert.domain && (
              <span className="px-2 py-0.5 rounded-md bg-indigo-50 text-indigo-700 border border-indigo-200 font-mono text-[10px] font-bold">
                🌐 {alert.domain}
              </span>
            )}
          </div>

          {alert.previewText && (
            <p className="text-xs text-slate-800 bg-slate-50 border border-slate-200/80 rounded-2xl p-3 line-clamp-2 leading-relaxed">
              "{alert.previewText}"
            </p>
          )}

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-1.5 rounded-xl text-xs font-bold text-slate-500 hover:bg-slate-100 transition-colors cursor-pointer"
            >
              Dismiss
            </button>
            <button
              type="button"
              onClick={() => {
                onOpenChat(alert);
                onClose();
              }}
              className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-extrabold inline-flex items-center gap-1.5 shadow-sm transition-colors cursor-pointer"
            >
              <span>Monitor Live Chat</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

