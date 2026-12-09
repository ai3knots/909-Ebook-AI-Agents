'use client';

import React from 'react';
import { PhoneCall, Volume2 } from 'lucide-react';
import { formatDuration, formatRelativeDate } from '../types';

interface DrawerCallLogsSectionProps {
  calls: any[];
}

export default function DrawerCallLogsSection({ calls }: DrawerCallLogsSectionProps) {
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
          <PhoneCall className="w-3.5 h-3.5 text-blue-600" />
          <span>Voice Call History & Recordings ({calls.length})</span>
        </h4>
      </div>

      {calls.length === 0 ? (
        <div className="p-4 rounded-2xl bg-white border border-slate-200/80 text-xs text-slate-400">
          No voice calls recorded for this author yet.
        </div>
      ) : (
        calls.map((cl: any) => (
          <div
            key={cl._id}
            className="p-4 rounded-2xl bg-white border border-slate-200/90 shadow-xs space-y-2.5"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                    cl.callStatus === 'completed'
                      ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                      : 'bg-blue-50 text-blue-700 border border-blue-200'
                  }`}
                >
                  {cl.callStatus}
                </span>
                <span className="text-xs font-bold text-slate-800">
                  {cl.callOutcome || 'Voice Consultation'}
                </span>
                {cl.callDurationSecs > 0 && (
                  <span className="text-[11px] font-mono text-slate-500">
                    ({formatDuration(cl.callDurationSecs)})
                  </span>
                )}
              </div>
              <span className="text-[11px] text-slate-400">
                {formatRelativeDate(cl.createdAt)}
              </span>
            </div>

            {cl.callSummary && (
              <p className="text-xs text-slate-600 leading-relaxed bg-slate-50 p-3 rounded-xl border border-slate-100">
                {cl.callSummary}
              </p>
            )}

            {cl.elevenlabsConversationId && (
              <div className="pt-1">
                <div className="text-[10px] font-bold text-slate-400 uppercase mb-1 flex items-center gap-1">
                  <Volume2 className="w-3 h-3 text-blue-500" />
                  <span>ElevenLabs Call Audio</span>
                </div>
                <audio
                  controls
                  preload="none"
                  src={`/api/conversations/${cl.elevenlabsConversationId}/audio`}
                  className="w-full h-9"
                />
              </div>
            )}
          </div>
        ))
      )}
    </div>
  );
}

