'use client';

import React from 'react';
import toast from 'react-hot-toast';
import { Eye, Globe, Maximize2, RotateCcw, X } from 'lucide-react';
import CountryFlag from './CountryFlag';

export type VisitorCornerKind = 'new_visitor' | 'returning_visitor' | 'widget_opened';

export interface VisitorCornerAlertPayload {
  toastId: string;
  kind: VisitorCornerKind;
  title: string;
  locationLabel: string;
  domain: string;
  country?: string;
  countryCode?: string;
  adsTag?: string;
  sessionId: string;
  chatId?: string;
  leadId?: string;
}

interface VisitorCornerCardProps {
  tId: string;
  visible: boolean;
  payload: VisitorCornerAlertPayload;
  onOpenVisitor?: (payload: VisitorCornerAlertPayload) => void;
}

function VisitorCornerCard({
  tId,
  visible,
  payload,
  onOpenVisitor,
}: VisitorCornerCardProps) {
  const isReturning = payload.kind === 'returning_visitor';
  const isWidgetOpen = payload.kind === 'widget_opened';

  const badgeStyle = isWidgetOpen
    ? 'bg-indigo-100 text-indigo-800 border-indigo-200'
    : isReturning
      ? 'bg-amber-100 text-amber-800 border-amber-200'
      : 'bg-emerald-100 text-emerald-800 border-emerald-200';

  const iconStyle = isWidgetOpen
    ? 'bg-indigo-50 text-indigo-600'
    : isReturning
      ? 'bg-amber-50 text-amber-600'
      : 'bg-emerald-50 text-emerald-600';

  return (
    <div
      className={`w-80 max-w-[calc(100vw-2rem)] bg-white rounded-2xl shadow-lg border border-slate-200/90 p-3 transition-all pointer-events-auto ${
        visible ? 'animate-in fade-in slide-in-from-right-4' : 'opacity-0 scale-95'
      }`}
    >
      <div className="flex items-start gap-2.5">
        <div className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${iconStyle}`}>
          {isWidgetOpen ? (
            <Maximize2 className="w-4 h-4" />
          ) : isReturning ? (
            <RotateCcw className="w-4 h-4" />
          ) : (
            <Eye className="w-4 h-4" />
          )}
        </div>

        <div className="flex-1 min-w-0">
          <div className="flex items-center justify-between gap-1.5">
            <span
              className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wide border truncate ${badgeStyle}`}
            >
              {payload.title}
            </span>
            <button
              type="button"
              onClick={() => toast.dismiss(tId)}
              className="p-0.5 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer shrink-0"
              title="Close"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="flex items-center gap-1.5 text-[11px] font-bold text-slate-800 mt-1 truncate">
            {(payload.countryCode || payload.country) && (
              <CountryFlag
                countryCode={payload.countryCode || payload.country}
                countryName={payload.country}
              />
            )}
            <span className="truncate">{payload.locationLabel || 'Unknown Location'}</span>
          </div>

          <div className="flex items-center justify-between gap-2 mt-1">
            <div className="flex items-center gap-1 text-[10px] text-slate-500 font-mono truncate">
              <Globe className="w-3 h-3 text-slate-400 shrink-0" />
              <span className="truncate">{payload.domain}</span>
              {payload.adsTag && (
                <span className="text-blue-600 font-sans font-bold ml-1">{payload.adsTag}</span>
              )}
            </div>

            {onOpenVisitor && (
              <button
                type="button"
                onClick={() => {
                  toast.dismiss(tId);
                  onOpenVisitor(payload);
                }}
                className="px-2 py-0.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[10px] font-bold shrink-0 cursor-pointer transition-colors"
              >
                Open
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * Fires a lightweight top-right side-corner toast for website visitor events
 * (keeps the center screen strictly reserved for Chat Started & Call Started).
 */
export function showVisitorSideCornerToast(
  payload: VisitorCornerAlertPayload,
  onOpenVisitor?: (payload: VisitorCornerAlertPayload) => void
) {
  toast.custom(
    (t) => (
      <VisitorCornerCard
        tId={t.id}
        visible={t.visible}
        payload={payload}
        onOpenVisitor={onOpenVisitor}
      />
    ),
    {
      id: payload.toastId,
      position: 'top-right',
      duration: 3000,
    }
  );
}

