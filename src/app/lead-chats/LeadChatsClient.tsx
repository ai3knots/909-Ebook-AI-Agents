'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { Card, SearchInput } from '@/components/ui';
import type { LeadChatInboxData } from '@/services/leadChat/leadChatInbox.service';
import InboxStats from './components/InboxStats';
import ChatsTable from './components/ChatsTable';
import LeadsTable from './components/LeadsTable';
import ChatDrawer from './components/ChatDrawer';
import { useBrandChatStream } from './hooks/useBrandChatStream';
import { useChatTranscript } from './hooks/useChatTranscript';
import { chatMatches, chatVisitorName, isChatOnline, leadMatches } from './inboxFormat';

type InboxTab = 'chats' | 'leads';
const ONLINE_TICK_MS = 15_000;

/** Clock for "online now" and "x minutes ago", corrected to the server's time. */
function useNow(serverNowMs: number) {
  const [offset] = useState(() => serverNowMs - Date.now());
  const [now, setNow] = useState(serverNowMs);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now() + offset), ONLINE_TICK_MS);
    return () => clearInterval(timer);
  }, [offset]);
  return now;
}

function TabButton({ active, label, onClick }: { active: boolean; label: string; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      className={`px-3.5 py-1.5 rounded-lg text-sm font-bold transition-colors ${
        active ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-800'
      }`}
    >
      {label}
    </button>
  );
}

export default function LeadChatsClient({
  data,
  companyName,
  advisorName,
}: {
  data: LeadChatInboxData;
  companyName: string;
  /** The brand's chat advisor (Studio: Michael). */
  advisorName: string;
}) {
  const nowMs = useNow(data.serverNowMs);
  const [tab, setTab] = useState<InboxTab>('chats');
  const [search, setSearch] = useState('');
  // ?chat=<id> (e.g. from Live Visitors) opens that chat straight away.
  const searchParams = useSearchParams();
  const [openChatId, setOpenChatId] = useState<string | null>(() => searchParams.get('chat'));
  const { transcript, error, reload, setAgentEnabled } = useChatTranscript(openChatId);

  useBrandChatStream((sessionId) => {
    if (transcript && sessionId === transcript.sessionId) void reload();
  });

  const query = search.trim().toLowerCase();
  const chats = useMemo(() => data.chats.filter((chat) => chatMatches(chat, query)), [data.chats, query]);
  const leads = useMemo(() => data.leads.filter((lead) => leadMatches(lead, query)), [data.leads, query]);
  const onlineCount = data.chats.filter((chat) => isChatOnline(chat, nowMs)).length;
  const openChat = data.chats.find((chat) => chat._id === openChatId);

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-extrabold text-slate-900">Live Chats</h1>
        <p className="text-sm text-slate-500">
          {companyName}: website chats and the leads they captured. A team member calls every lead back.
        </p>
      </div>

      <InboxStats onlineCount={onlineCount} chatCount={data.chats.length} leadCount={data.leads.length} />

      <Card padding="none">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 border-b border-slate-100">
          <div className="inline-flex rounded-xl bg-slate-100 p-1">
            <TabButton active={tab === 'chats'} label={`Chats (${chats.length})`} onClick={() => setTab('chats')} />
            <TabButton active={tab === 'leads'} label={`Leads (${leads.length})`} onClick={() => setTab('leads')} />
          </div>
          <SearchInput
            value={search}
            onChange={setSearch}
            placeholder="Search name, phone, email, message…"
            className="sm:w-80"
          />
        </div>
        {tab === 'chats' ? (
          <ChatsTable chats={chats} nowMs={nowMs} onOpen={(chat) => setOpenChatId(chat._id)} />
        ) : (
          <LeadsTable leads={leads} />
        )}
      </Card>

      {openChatId && (
        <ChatDrawer
          title={openChat ? chatVisitorName(openChat) : 'Chat'}
          transcript={transcript}
          error={error}
          onClose={() => setOpenChatId(null)}
          onReload={reload}
          onAgentChanged={setAgentEnabled}
          advisorName={advisorName}
        />
      )}
    </div>
  );
}
