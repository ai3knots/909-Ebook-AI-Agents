'use client';

import React from 'react';
import { FileText } from 'lucide-react';
import { LIVE_CHAT_ADVISOR } from '@/lib/liveChatAdvisorConfig';

interface ChatToCallTranscriptCardProps {
  activeAgentId?: string;
  fullChatTranscript?: string;
}

export default function ChatToCallTranscriptCard({
  activeAgentId,
  fullChatTranscript,
}: ChatToCallTranscriptCardProps) {
  return (
    <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-5 space-y-3 shadow-xl">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-bold text-white flex items-center gap-2">
          <FileText className="w-4 h-4 text-amber-400" />
          ElevenLabs Dynamic Context
        </h3>
        <div className="flex items-center gap-2">
          <span className="text-[10px] text-indigo-400 font-mono px-2 py-0.5 rounded bg-indigo-500/10 border border-indigo-400/20">
            Agent: {activeAgentId || 'agent_3701m52xrn67ezt9b2c3xsn53qse'}
          </span>
          <span className="text-[10px] text-amber-400 font-semibold px-2 py-0.5 rounded bg-amber-500/10 border border-amber-400/20">
            {'{{full_chat_transcript}}'}
          </span>
        </div>
      </div>

      <p className="text-[11px] text-slate-400 leading-relaxed">
        This exact chronological dialogue is passed to ElevenLabs upon dialing, so {LIVE_CHAT_ADVISOR.name} on the phone already knows everything discussed:
      </p>

      <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 max-h-56 overflow-y-auto text-xs font-mono text-slate-300 whitespace-pre-wrap leading-relaxed">
        {fullChatTranscript || (
          <span className="text-slate-600 italic">
            Start chatting on the left to see the transcript build here in real time...
          </span>
        )}
      </div>
    </div>
  );
}
