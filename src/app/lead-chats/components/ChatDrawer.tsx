'use client';

import React, { useEffect, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import { Send, X } from 'lucide-react';
import { Button } from '@/components/ui';
import {
  sendAdminReplyService,
  toggleChatAdvisorService,
} from '@/app/new-live-chat/services/liveChatActions.service';
import type { InboxTranscript, InboxTranscriptMessage } from '@/services/leadChat/leadChatTranscript.service';
import { formatEst } from '../inboxFormat';

function roleLabel(role: InboxTranscriptMessage['role'], advisorName: string): string {
  if (role === 'agent') return `${advisorName} (AI)`;
  return { user: 'Visitor', admin: 'Team', system: 'System' }[role];
}

function MessageBubble({ message, advisorName }: { message: InboxTranscriptMessage; advisorName: string }) {
  const fromVisitor = message.role === 'user';
  if (message.role === 'system') {
    return <p className="text-center text-[11px] text-slate-400 italic">{message.content}</p>;
  }
  return (
    <div className={`flex ${fromVisitor ? 'justify-start' : 'justify-end'}`}>
      <div
        className={`max-w-[80%] rounded-2xl px-3.5 py-2 text-sm whitespace-pre-wrap ${
          fromVisitor ? 'bg-white border border-slate-200 text-slate-800' : 'bg-amber-600 text-white'
        }`}
      >
        <p className="text-[10px] font-bold opacity-70 mb-0.5">
          {roleLabel(message.role, advisorName)} · {formatEst(message.timestamp)}
        </p>
        {message.content}
      </div>
    </div>
  );
}

function TakeoverToggle({
  transcript,
  advisorName,
  onChanged,
}: {
  transcript: InboxTranscript;
  advisorName: string;
  onChanged: (agentEnabled: boolean) => void;
}) {
  const [busy, setBusy] = useState(false);
  const next = !transcript.agentEnabled;
  const toggle = async () => {
    setBusy(true);
    const res = await toggleChatAdvisorService(transcript.chatId, next);
    setBusy(false);
    if (!res.success) return toast.error(res.error || 'Could not change who replies');
    onChanged(next);
    toast.success(next ? `${advisorName} is replying again` : 'You took over this chat');
  };
  return (
    <Button size="xs" variant={transcript.agentEnabled ? 'secondary' : 'success'} loading={busy} onClick={toggle}>
      {transcript.agentEnabled ? 'Take over' : `Hand back to ${advisorName}`}
    </Button>
  );
}

function ReplyBox({ chatId, onSent }: { chatId: string; onSent: () => void }) {
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const send = async () => {
    const message = text.trim();
    if (!message) return;
    setSending(true);
    const res = await sendAdminReplyService(chatId, message);
    setSending(false);
    if (!res.success) return toast.error(res.error || 'Message not sent');
    setText('');
    onSent();
  };
  return (
    <div className="flex items-end gap-2 border-t border-slate-200 p-3 bg-white">
      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            void send();
          }
        }}
        rows={2}
        placeholder="Reply to the visitor…"
        className="flex-1 resize-none rounded-xl border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:border-amber-500 focus:ring-2 focus:ring-amber-500/20"
      />
      <Button size="sm" loading={sending} onClick={send} leftIcon={<Send className="w-3.5 h-3.5" />}>
        Send
      </Button>
    </div>
  );
}

export default function ChatDrawer({
  title,
  transcript,
  error,
  onClose,
  onReload,
  onAgentChanged,
  advisorName,
}: {
  advisorName: string;
  title: string;
  transcript: InboxTranscript | null;
  error: string;
  onClose: () => void;
  onReload: () => void;
  onAgentChanged: (agentEnabled: boolean) => void;
}) {
  const endRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [transcript?.messages.length]);

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div className="absolute inset-0 bg-slate-900/40" onClick={onClose} />
      <aside className="relative flex h-full w-full max-w-[520px] flex-col bg-slate-50 shadow-2xl">
        <header className="flex items-center justify-between gap-3 border-b border-slate-200 bg-white px-4 py-3">
          <h2 className="truncate font-bold text-slate-900">{title}</h2>
          <div className="flex items-center gap-2">
            {transcript && <TakeoverToggle transcript={transcript} advisorName={advisorName} onChanged={onAgentChanged} />}
            <button onClick={onClose} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100" aria-label="Close">
              <X className="w-5 h-5" />
            </button>
          </div>
        </header>
        <div className="flex-1 space-y-3 overflow-y-auto p-4">
          {error && <p className="text-sm text-rose-600">{error}</p>}
          {!transcript && !error && <p className="text-sm text-slate-400">Loading chat…</p>}
          {transcript?.messages.map((message, i) => <MessageBubble key={i} message={message} advisorName={advisorName} />)}
          <div ref={endRef} />
        </div>
        {transcript && <ReplyBox chatId={transcript.chatId} onSent={onReload} />}
      </aside>
    </div>
  );
}
