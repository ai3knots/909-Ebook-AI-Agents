'use client';

import React from 'react';
import { Sparkles, RefreshCw } from 'lucide-react';

interface ChatAiSummaryCardProps {
  summary: string;
  outcome?: string;
  isSummarizing: boolean;
  onRefreshSummary: () => void;
}

export default function ChatAiSummaryCard({
  summary,
  outcome,
  isSummarizing,
  onRefreshSummary,
}: ChatAiSummaryCardProps) {
  return (
    <div className="bg-white rounded-2xl p-5 sm:p-6 shadow-sm border border-slate-200/80 space-y-4">
      <div className="flex items-center justify-between flex-wrap gap-2">
        <div className="flex items-center gap-2">
          <div className="p-2 rounded-xl bg-amber-500/10 text-amber-600 border border-amber-400/20">
            <Sparkles className="w-4 h-4 text-amber-500" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-base font-extrabold text-slate-900">AI Chat Intelligence</h2>
              {outcome && (
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800 border border-amber-200/60">
                  {outcome}
                </span>
              )}
            </div>
            <p className="text-[11px] text-slate-400 font-medium">Powered by Google Gemini 3.5 Flash-Lite</p>
          </div>
        </div>

        <button
          onClick={onRefreshSummary}
          disabled={isSummarizing}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-700 text-xs font-bold transition-all border border-amber-300/60 disabled:opacity-50 cursor-pointer"
          title="Re-analyze transcript and generate new summary"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isSummarizing ? 'animate-spin' : ''}`} />
          <span>{isSummarizing ? 'Analyzing...' : 'Refresh Summary'}</span>
        </button>
      </div>

      {/* Executive Summary Content */}
      <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/70 text-slate-700 text-sm leading-relaxed font-medium">
        {isSummarizing && !summary ? (
          <div className="flex items-center justify-center py-4 gap-2 text-amber-600 text-xs font-bold animate-pulse">
            <Sparkles className="w-4 h-4 animate-spin text-amber-500" />
            <span>Analyzing conversation intelligence with Gemini 3.5 Flash-Lite...</span>
          </div>
        ) : summary ? (
          <p className="whitespace-pre-wrap">{summary}</p>
        ) : (
          <div className="text-center py-4 text-slate-400 text-xs">
            <p className="mb-2">No executive summary generated yet.</p>
            <button
              onClick={onRefreshSummary}
              disabled={isSummarizing}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-gradient-to-r from-amber-500 to-orange-600 text-white font-bold text-xs shadow-sm hover:opacity-90 cursor-pointer"
            >
              <Sparkles className="w-3 h-3" /> Generate AI Summary
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
