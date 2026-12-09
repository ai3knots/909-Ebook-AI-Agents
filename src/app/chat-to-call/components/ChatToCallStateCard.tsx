'use client';

import React from 'react';
import { Database, RefreshCw, CheckCircle2, Zap } from 'lucide-react';
import { SessionData } from '../types';

interface ChatToCallStateCardProps {
  sessionData: SessionData | null;
  isRefreshing: boolean;
  onRefresh: () => void;
}

export default function ChatToCallStateCard({
  sessionData,
  isRefreshing,
  onRefresh,
}: ChatToCallStateCardProps) {
  return (
    <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-5 space-y-4 shadow-xl">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-bold text-white flex items-center gap-2">
          <Database className="w-4 h-4 text-indigo-400" />
          Live Chat-to-Call State
        </h3>
        <button
          onClick={onRefresh}
          className="text-xs text-slate-400 hover:text-white flex items-center gap-1 transition-colors cursor-pointer"
        >
          <RefreshCw className={`w-3 h-3 ${isRefreshing ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {/* Stage Badges */}
      <div className="grid grid-cols-2 gap-3 text-xs">
        <div className="p-3 rounded-xl bg-slate-950 border border-slate-800">
          <span className="text-slate-400 block text-[10px] uppercase font-bold">Current Stage</span>
          <span className="text-indigo-400 font-extrabold text-xs sm:text-sm">
            {sessionData?.conversationStage || 'INITIAL_ENGAGEMENT'}
          </span>
        </div>

        <div className="p-3 rounded-xl bg-slate-950 border border-slate-800">
          <span className="text-slate-400 block text-[10px] uppercase font-bold">Call Trigger State</span>
          <span
            className={`font-extrabold text-xs sm:text-sm flex items-center gap-1.5 ${
              sessionData?.callTriggered
                ? 'text-emerald-400 animate-pulse'
                : 'text-amber-400'
            }`}
          >
            {sessionData?.callTriggered ? (
              <>
                <CheckCircle2 className="w-4 h-4" />
                Triggered (Dialed)
              </>
            ) : (
              <>
                <Zap className="w-3.5 h-3.5" />
                Awaiting Phone / Intent
              </>
            )}
          </span>
        </div>
      </div>

      {/* Captured Lead Contact Details */}
      <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 space-y-2 text-xs">
        <span className="text-slate-400 block text-[10px] uppercase font-bold">
          Captured Author Memory
        </span>
        <div className="grid grid-cols-2 gap-2 text-slate-300">
          <div>
            <span className="text-slate-500 text-[11px] block">Name:</span>
            <span className="font-medium text-white">{sessionData?.lead?.name || 'Pending...'}</span>
          </div>
          <div>
            <span className="text-slate-500 text-[11px] block">Phone:</span>
            <span className="font-medium text-emerald-400">{sessionData?.lead?.phone || 'Pending...'}</span>
          </div>
          <div>
            <span className="text-slate-500 text-[11px] block">Email:</span>
            <span className="font-medium text-white truncate block">
              {sessionData?.lead?.email || 'Optional (Not provided)'}
            </span>
          </div>
          <div>
            <span className="text-slate-500 text-[11px] block">Book Topic:</span>
            <span className="font-medium text-white truncate block">
              {sessionData?.lead?.bookTopic || 'Pending...'}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
