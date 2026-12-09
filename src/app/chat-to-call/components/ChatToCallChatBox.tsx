'use client';

import React from 'react';
import {
  PhoneCall,
  Send,
  User,
  Bot,
  Clock,
  Eye,
  Zap,
} from 'lucide-react';
import { Message, SimulationMode, TurnStatus } from '../types';
import { LIVE_CHAT_ADVISOR } from '@/lib/liveChatAdvisorConfig';

interface ChatToCallChatBoxProps {
  sessionId: string;
  messages: Message[];
  inputValue: string;
  onInputChange: (val: string) => void;
  onSendMessage: (textToSend?: string) => void;
  isLoading: boolean;
  simulationMode: SimulationMode;
  onToggleSimulationMode: () => void;
  configuredDelaySeconds?: number;
  turnStatus: TurnStatus;
  secondsRemaining: number;
  bufferedCount: number;
  callTriggered?: boolean;
  testPrompts: string[];
  channel?: 'live' | 'smm';
  messagesEndRef: React.RefObject<HTMLDivElement | null>;
  inputRef: React.RefObject<HTMLInputElement | null>;
}

export default function ChatToCallChatBox({
  sessionId,
  messages,
  inputValue,
  onInputChange,
  onSendMessage,
  isLoading,
  simulationMode,
  onToggleSimulationMode,
  configuredDelaySeconds = 30,
  turnStatus,
  secondsRemaining,
  bufferedCount,
  callTriggered,
  testPrompts,
  channel = 'live',
  messagesEndRef,
  inputRef,
}: ChatToCallChatBoxProps) {
  const isLive = channel === 'live';
  const advisorName = isLive ? LIVE_CHAT_ADVISOR.name : 'Emma';

  return (
    <div className="bg-slate-900/90 border border-slate-800 rounded-2xl flex flex-col h-[700px] shadow-2xl overflow-hidden">
      {/* Chat Header */}
      <div className="p-4 bg-slate-950/80 border-b border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className={`w-10 h-10 rounded-full flex items-center justify-center text-white font-bold text-sm shadow-md flex-shrink-0 ${
            isLive 
              ? 'bg-gradient-to-tr from-amber-500 to-orange-500 ring-2 ring-amber-400/30'
              : 'bg-gradient-to-tr from-indigo-600 to-blue-600 ring-2 ring-indigo-400/30'
          }`}>
            {isLive ? 'LC' : 'SM'}
          </div>
          <div>
            <h3 className="text-sm font-bold text-white flex items-center gap-2">
              {advisorName} ({isLive ? 'Website Live Chat Consultant' : 'SMM Social Media Consultant'})
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse"></span>
            </h3>
            <p className="text-[11px] text-slate-400 flex items-center gap-1.5 flex-wrap">
              <span>Endpoint:</span>
              <code className={isLive ? "text-amber-400 font-bold" : "text-indigo-400 font-bold"}>
                /api/chat-to-call?channel={channel}
              </code>
              <span className="text-slate-600">•</span>
              <span className="text-slate-300 font-semibold">
                {isLive ? 'Rates: $299 Ballpark • $699/$999/$1,799' : 'Rates: $199 Ballpark • $199/$399/$599'}
              </span>
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto">
          {/* Interactive Delay Toggle Pill */}
          <button
            type="button"
            onClick={onToggleSimulationMode}
            className={`px-3 py-1.5 rounded-full text-xs font-bold border transition-all flex items-center gap-1.5 shadow-sm cursor-pointer ${
              simulationMode === 'meta-delay'
                ? 'bg-amber-500/20 border-amber-400/50 text-amber-300 hover:bg-amber-500/30'
                : 'bg-emerald-950/60 border-emerald-500/40 text-emerald-300 hover:bg-emerald-900/50'
            }`}
            title={
              simulationMode === 'meta-delay'
                ? `Configured ${configuredDelaySeconds}s delay active. Click to switch to Instant mode.`
                : `Instant direct JSON mode active. Click to activate configured ${configuredDelaySeconds}s delay.`
            }
          >
            {simulationMode === 'meta-delay' ? (
              <>
                <Clock className="w-3.5 h-3.5 text-amber-400" />
                <span>{isLive ? `Live Delay: ${configuredDelaySeconds}s Active` : `SMM Delay: ${configuredDelaySeconds}s Active`}</span>
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse ml-0.5"></span>
              </>
            ) : (
              <>
                <Zap className="w-3.5 h-3.5 text-emerald-400" />
                <span>Instant Reply (~300ms)</span>
              </>
            )}
          </button>

          {callTriggered && (
            <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-500/20 border border-emerald-400/40 text-emerald-400 text-xs font-bold animate-pulse">
              <PhoneCall className="w-3.5 h-3.5" />
              Call Dialed!
            </div>
          )}
        </div>
      </div>

      {/* Messages Area */}
      <div className="flex-1 overflow-y-auto p-4 space-y-3.5">
        {messages.map((m) => (
          <div
            key={m.id}
            className={`flex gap-2.5 max-w-[85%] ${
              m.role === 'user' ? 'ml-auto flex-row-reverse' : 'mr-auto'
            }`}
          >
            <div
              className={`w-7 h-7 rounded-full flex-shrink-0 flex items-center justify-center text-xs font-bold ${
                m.role === 'user'
                  ? 'bg-indigo-600 text-white'
                  : 'bg-amber-600 text-white'
              }`}
            >
              {m.role === 'user' ? <User className="w-3.5 h-3.5" /> : <Bot className="w-3.5 h-3.5" />}
            </div>

            <div
              className={`rounded-2xl px-4 py-2.5 text-xs sm:text-sm leading-relaxed shadow-md ${
                m.role === 'user'
                  ? 'bg-indigo-600 text-white rounded-tr-none'
                  : 'bg-slate-800 text-slate-100 border border-slate-700/60 rounded-tl-none'
              }`}
            >
              <div className="whitespace-pre-wrap">{m.text}</div>
              <span className="block text-[10px] opacity-60 mt-1 text-right">
                {m.timestamp}
              </span>
            </div>
          </div>
        ))}

        {/* Silent Reading Pause State (~22s) */}
        {turnStatus === 'reading' && (
          <div className="flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl bg-slate-950/90 border border-blue-500/20 text-xs text-slate-300 shadow-md">
            <div className="w-5 h-5 rounded-full bg-blue-500/20 text-blue-400 flex items-center justify-center flex-shrink-0">
              <Eye className="w-3 h-3" />
            </div>
            <div className="flex-1 flex items-center justify-between">
              <div className="flex items-center gap-1.5">
                <span className="font-bold text-blue-400">Seen</span>
                <span className="text-slate-400">• {advisorName} is reading silently (no typing)</span>
                {bufferedCount > 1 && (
                  <span className="px-2 py-0.5 rounded-full bg-indigo-500/20 border border-indigo-400/30 text-indigo-300 text-[10px] font-bold">
                    {bufferedCount} messages batched
                  </span>
                )}
              </div>
              <span className="font-mono text-amber-400 font-bold bg-amber-500/10 px-2 py-0.5 rounded text-[11px]">
                {secondsRemaining}s
              </span>
            </div>
          </div>
        )}

        {/* Typing State (~8s) */}
        {turnStatus === 'typing' && (
          <div className="flex items-center gap-2.5 text-xs text-amber-300 py-1">
            <div className="w-7 h-7 rounded-full bg-amber-600/30 flex items-center justify-center flex-shrink-0">
              <Bot className="w-3.5 h-3.5 text-amber-400 animate-pulse" />
            </div>
            <div className="flex items-center gap-2.5 bg-slate-800/90 border border-amber-500/30 rounded-2xl px-4 py-2 text-slate-100 rounded-tl-none shadow-md">
              <div className="flex items-center gap-1">
                <span className="w-2 h-2 rounded-full bg-amber-400 animate-bounce" style={{ animationDelay: '0ms' }} />
                <span className="w-2 h-2 rounded-full bg-amber-400 animate-bounce" style={{ animationDelay: '150ms' }} />
                <span className="w-2 h-2 rounded-full bg-amber-400 animate-bounce" style={{ animationDelay: '300ms' }} />
              </div>
              <span className="text-[11px] text-slate-300">
                {advisorName} is typing... <span className="font-mono text-amber-400 font-bold ml-1">{secondsRemaining}s</span>
              </span>
            </div>
          </div>
        )}

        {/* Instant mode loading fallback */}
        {isLoading && simulationMode === 'instant' && (
          <div className="flex items-center gap-2 text-xs text-slate-400 italic py-1">
            <div className="w-6 h-6 rounded-full bg-amber-600/30 flex items-center justify-center">
              <Bot className="w-3.5 h-3.5 text-amber-400 animate-pulse" />
            </div>
            {advisorName} is formulating response...
          </div>
        )}

        <div ref={messagesEndRef} />
      </div>

      {/* Quick Test Prompt Pills */}
      <div className="p-2.5 bg-slate-950/70 border-t border-slate-800 flex items-center gap-1.5 overflow-x-auto text-[11px] text-slate-300">
        <span className="text-slate-500 font-semibold uppercase text-[10px] px-1 flex-shrink-0">
          Quick Test:
        </span>
        {testPrompts.map((p, idx) => (
          <button
            key={idx}
            onClick={() => onSendMessage(p)}
            disabled={isLoading && simulationMode === 'instant'}
            className="px-2.5 py-1 rounded-lg bg-slate-800/80 hover:bg-slate-700 border border-slate-700 text-slate-200 whitespace-nowrap transition-colors disabled:opacity-50 cursor-pointer"
          >
            {p.length > 40 ? p.slice(0, 38) + '...' : p}
          </button>
        ))}
      </div>

      {/* Input Bar */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onSendMessage();
        }}
        className="p-3 bg-slate-950 border-t border-slate-800 flex items-center gap-2"
      >
        <input
          ref={inputRef}
          type="text"
          value={inputValue}
          onChange={(e) => onInputChange(e.target.value)}
          placeholder={
            turnStatus === 'reading'
              ? 'Type another message to test debouncing (timer will reset)...'
              : `Type your message to ${advisorName}...`
          }
          disabled={isLoading && simulationMode === 'instant'}
          className="flex-1 bg-slate-900 border border-slate-700 rounded-xl px-4 py-2.5 text-sm text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500"
        />
        <button
          type="submit"
          disabled={!inputValue.trim() || (isLoading && simulationMode === 'instant')}
          className="p-2.5 bg-indigo-600 hover:bg-indigo-500 disabled:bg-slate-800 disabled:opacity-40 text-white rounded-xl transition-all cursor-pointer"
        >
          <Send className="w-4 h-4" />
        </button>
      </form>
    </div>
  );
}
