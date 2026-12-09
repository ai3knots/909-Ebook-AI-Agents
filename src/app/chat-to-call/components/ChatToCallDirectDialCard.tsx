'use client';

import React from 'react';
import { PhoneCall, RefreshCw, CheckCircle2, AlertCircle } from 'lucide-react';
import { ActiveVoiceConfig } from '../types';
import { LIVE_CHAT_ADVISOR } from '@/lib/liveChatAdvisorConfig';

interface ChatToCallDirectDialCardProps {
  channel?: 'live' | 'smm';
  activeVoiceConfig: ActiveVoiceConfig | null;
  testPhone: string;
  testName: string;
  testTopic: string;
  testWritingStage: string;
  testCallReason: string;
  onPhoneChange: (val: string) => void;
  onNameChange: (val: string) => void;
  onTopicChange: (val: string) => void;
  onWritingStageChange: (val: string) => void;
  onCallReasonChange: (val: string) => void;
  isDialingTest: boolean;
  testCallResult: any;
  onDirectTestCall: () => void;
}

export default function ChatToCallDirectDialCard({
  channel = 'live',
  activeVoiceConfig,
  testPhone,
  testName,
  testTopic,
  testWritingStage,
  testCallReason,
  onPhoneChange,
  onNameChange,
  onTopicChange,
  onWritingStageChange,
  onCallReasonChange,
  isDialingTest,
  testCallResult,
  onDirectTestCall,
}: ChatToCallDirectDialCardProps) {
  const isLive = channel === 'live';

  return (
    <div className={`border rounded-2xl p-5 space-y-3.5 shadow-xl transition-all ${
      isLive 
        ? 'bg-gradient-to-br from-amber-950/30 via-slate-900 to-slate-900 border-amber-500/30'
        : 'bg-gradient-to-br from-indigo-950/40 via-slate-900 to-slate-900 border-indigo-500/30'
    }`}>
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-bold text-white flex items-center gap-2">
          <PhoneCall className={`w-4 h-4 ${isLive ? 'text-amber-400' : 'text-emerald-400'}`} />
          Instant Direct Dial Test ({isLive ? 'Live Chat Voice Agent' : 'SMM Voice Agent'})
        </h3>
        <div className="flex items-center gap-1.5">
          <span className={`text-[10px] font-mono px-2 py-0.5 rounded ${
            isLive 
              ? 'text-amber-300 bg-amber-500/10 border border-amber-400/20' 
              : 'text-indigo-300 bg-indigo-500/10 border border-indigo-400/20'
          }`}>
            Caller ID: {activeVoiceConfig?.phoneNumber || '+1 972 961 2852'}
          </span>
          <span className="text-[10px] text-emerald-400 font-semibold px-2 py-0.5 rounded bg-emerald-500/10 border border-emerald-400/20">
            Live SIP Trunk
          </span>
        </div>
      </div>

      <p className="text-[11px] text-slate-400 leading-relaxed">
        Test dialing the active {isLive ? 'Website Live Chat' : 'SMM Messenger'} voice agent (
        <span className={isLive ? "text-amber-300 font-mono" : "text-indigo-300 font-mono"}>
          {activeVoiceConfig?.agentName || (isLive ? LIVE_CHAT_ADVISOR.name : 'Emma')} - {activeVoiceConfig?.agentId || (isLive ? LIVE_CHAT_ADVISOR.defaultVoiceAgentId : 'agent_3701m52xrn67ezt9b2c3xsn53qse')}
        </span>
        ) with {isLive ? 'LIVE rates ($299-$2,999 / $699 / $999 / $1,799)' : 'SMM rates ($199-$599)'} directly via{' '}
        <span className="text-emerald-300 font-medium">
          {activeVoiceConfig?.phoneNumber || '+1 972 961 2852'}
        </span>
        :
      </p>

      <div className="space-y-2 text-xs">
        <div>
          <label className="text-[10px] uppercase font-bold text-slate-400 block mb-1">
            Phone Number (US Format)
          </label>
          <input
            type="text"
            value={testPhone}
            onChange={(e) => onPhoneChange(e.target.value)}
            placeholder="+1 (555) 000-0000"
            className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-1.5 text-white text-xs font-mono focus:ring-1 focus:ring-emerald-500 focus:outline-none"
          />
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="text-[10px] uppercase font-bold text-slate-400 block mb-1">
              Author Name
            </label>
            <input
              type="text"
              value={testName}
              onChange={(e) => onNameChange(e.target.value)}
              placeholder="e.g. John Doe"
              className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-1.5 text-white text-xs focus:ring-1 focus:ring-indigo-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="text-[10px] uppercase font-bold text-slate-400 block mb-1">
              Book Topic / Genre
            </label>
            <input
              type="text"
              value={testTopic}
              onChange={(e) => onTopicChange(e.target.value)}
              placeholder="e.g. War and History Memoir"
              className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-1.5 text-white text-xs focus:ring-1 focus:ring-indigo-500 focus:outline-none"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="text-[10px] uppercase font-bold text-slate-400 block mb-1">
              Writing Stage
            </label>
            <input
              type="text"
              value={testWritingStage}
              onChange={(e) => onWritingStageChange(e.target.value)}
              placeholder="Completed manuscript (65k words)"
              className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-1.5 text-white text-xs focus:ring-1 focus:ring-indigo-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="text-[10px] uppercase font-bold text-slate-400 block mb-1">
              Call Reason / Goal
            </label>
            <input
              type="text"
              value={testCallReason}
              onChange={(e) => onCallReasonChange(e.target.value)}
              placeholder="Publishing options & plans"
              className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-1.5 text-white text-xs focus:ring-1 focus:ring-indigo-500 focus:outline-none"
            />
          </div>
        </div>

        <button
          onClick={onDirectTestCall}
          disabled={isDialingTest || !testPhone.trim()}
          className="w-full py-2.5 px-4 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-bold text-xs flex items-center justify-center gap-2 shadow-lg shadow-emerald-900/30 disabled:opacity-50 disabled:cursor-not-allowed transition-all cursor-pointer"
        >
          {isDialingTest ? (
            <>
              <RefreshCw className="w-3.5 h-3.5 animate-spin" />
              Dialing Outbound Call via ElevenLabs...
            </>
          ) : (
            <>
              <PhoneCall className="w-3.5 h-3.5" />
              🚀 Dial Test Call to {testPhone}
            </>
          )}
        </button>

        {testCallResult && (
          <div
            className={`p-3 rounded-xl border text-xs space-y-1 ${
              testCallResult.success
                ? 'bg-emerald-950/60 border-emerald-500/40 text-emerald-200'
                : 'bg-rose-950/60 border-rose-500/40 text-rose-200'
            }`}
          >
            <div className="font-bold flex items-center gap-1.5">
              {testCallResult.success ? (
                <>
                  <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                  Call Dialed Successfully! Phone Ringing...
                </>
              ) : (
                <>
                  <AlertCircle className="w-4 h-4 text-rose-400" />
                  Dialing Failed
                </>
              )}
            </div>
            {testCallResult.conversationId && (
              <p className="font-mono text-[11px] text-emerald-300">
                Conversation ID: {testCallResult.conversationId}
              </p>
            )}
            {testCallResult.error && (
              <p className="text-[11px] text-rose-300">{testCallResult.error}</p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
