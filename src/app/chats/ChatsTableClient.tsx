"use client";

import React, { useState, useEffect, useMemo } from "react";
import Link from "next/link";
import { 
  MessageCircle, 
  CheckCircle, 
  AlertCircle, 
  X, 
  Clock, 
  FileText, 
  User, 
  ExternalLink, 
  ArrowRight,
  Search,
  Filter,
  Bot,
  BotOff,
  Sparkles,
  Zap,
  Edit2,
  Check,
  CheckCheck,
  RefreshCw
} from "lucide-react";
import { 
  listChatsAction, 
  syncAllChatAuthorNamesAction, 
  syncSingleChatAuthorAction, 
  updateChatAuthorNameAction 
} from "@/actions/chat.actions";
import { isChatOngoing } from "@/lib/chatStatus";
import { getChatAuthorDetails } from "@/lib/authorName";
import FollowUpWindowBadge from "@/components/FollowUpWindowBadge";
import PagedList from "@/components/ui/PagedList";

function formatRelativeDate(dateString: string | Date) {
  const date = new Date(dateString);
  const now = new Date();
  const diffInMs = now.getTime() - date.getTime();
  const diffInMins = Math.floor(diffInMs / 60000);
  
  if (diffInMins < 1) return 'Just now';
  if (diffInMins < 60) return `${diffInMins}m ago`;
  const diffInHours = Math.floor(diffInMins / 60);
  if (diffInHours < 24) return `${diffInHours}h ago`;
  const diffInDays = Math.floor(diffInHours / 24);
  if (diffInDays < 7) return `${diffInDays}d ago`;
  
  return date.toLocaleDateString('en-US', {
    timeZone: 'America/New_York',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

function InstagramIcon({ className = "w-3.5 h-3.5" }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <rect width="20" height="20" x="2" y="2" rx="5" ry="5" />
      <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z" />
      <line x1="17.5" x2="17.51" y1="6.5" y2="6.5" />
    </svg>
  );
}

type FilterTab = 'all' | 'live' | 'messenger' | 'instagram' | 'ongoing' | 'takeover';

export default function ChatsTableClient({ chats: initialChats }: { chats: any[] }) {
  const [chats, setChats] = useState<any[]>(initialChats);
  const [selectedChat, setSelectedChat] = useState<any | null>(null);
  const [activeTab, setActiveTab] = useState<FilterTab>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [isSyncingNames, setIsSyncingNames] = useState(false);
  const [syncFeedback, setSyncFeedback] = useState<string | null>(null);
  const [editingChatId, setEditingChatId] = useState<string | null>(null);
  const [editNameText, setEditNameText] = useState('');
  const [isSavingName, setIsSavingName] = useState(false);

  const handleSyncNames = async () => {
    setIsSyncingNames(true);
    setSyncFeedback(null);
    try {
      const res = await syncAllChatAuthorNamesAction();
      if (res.success) {
        setSyncFeedback(`✅ Synced! Checked ${res.totalCount} chats, updated ${res.updatedCount} name(s).`);
        const fresh = await listChatsAction();
        if (fresh.success) {
          setChats(fresh.chats);
        }
      } else {
        setSyncFeedback(`⚠️ Sync notice: ${res.error || 'Failed'}`);
      }
    } catch (e: any) {
      setSyncFeedback(`❌ Error: ${e.message}`);
    } finally {
      setIsSyncingNames(false);
      setTimeout(() => setSyncFeedback(null), 6000);
    }
  };

  const handleStartEdit = (e: React.MouseEvent, chat: any, currentName: string) => {
    e.stopPropagation();
    setEditingChatId(chat._id);
    setEditNameText(currentName.startsWith('User ') ? '' : currentName);
  };

  const handleSaveEdit = async (e: React.MouseEvent, chatId: string) => {
    e.stopPropagation();
    if (!editNameText.trim()) return;
    setIsSavingName(true);
    try {
      const res = await updateChatAuthorNameAction(chatId, editNameText.trim());
      if (res.success) {
        setChats((prev) =>
          prev.map((c) => {
            if (c._id === chatId) {
              return {
                ...c,
                rawWebhookPayload: {
                  ...(c.rawWebhookPayload || {}),
                  visitor: {
                    ...(c.rawWebhookPayload?.visitor || {}),
                    name: editNameText.trim(),
                  },
                },
              };
            }
            return c;
          })
        );
        setEditingChatId(null);
      }
    } finally {
      setIsSavingName(false);
    }
  };

  const [syncingSingleId, setSyncingSingleId] = useState<string | null>(null);

  const handleSyncSingleChat = async (e: React.MouseEvent | null, chatId: string) => {
    if (e) e.stopPropagation();
    setSyncingSingleId(chatId);
    try {
      const res = await syncSingleChatAuthorAction(chatId);
      if (res.success && res.chat) {
        setChats((prev) => prev.map((c) => (c._id === chatId ? res.chat : c)));
        setSelectedChat((curr: any) => (curr && curr._id === chatId ? res.chat : curr));
        setSyncFeedback(`✅ Updated profile for "${res.resolvedName}"! (Source: ${res.source})`);
      } else {
        setSyncFeedback(`⚠️ Could not update: ${(!res.success ? res.error : undefined) || 'No new data found'}`);
      }
    } catch (err: any) {
      setSyncFeedback(`❌ Error: ${err.message}`);
    } finally {
      setSyncingSingleId(null);
      setTimeout(() => setSyncFeedback(null), 5000);
    }
  };

  useEffect(() => {
    setChats(initialChats);
  }, [initialChats]);

  useEffect(() => {
    const poll = async () => {
      if (typeof document !== "undefined" && document.hidden) return;
      const res = await listChatsAction();
      if (res.success) {
        setChats(res.chats);
        setSelectedChat((current: any | null) => {
          if (!current) return current;
          return res.chats.find((c: any) => c._id === current._id) || current;
        });
      }
    };

    poll();
    // Throttle chat table polling to 8s to prevent runaway CPU quota usage
    const interval = setInterval(poll, 8000);
    const onVisibility = () => {
      if (!document.hidden) poll();
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);

  // Compute counts for tabs
  const counts = useMemo(() => {
    return {
      all: chats.length,
      live: chats.filter((c) => c.chatType === 'Live' || c.platform === 'web').length,
      messenger: chats.filter((c) => c.platform === 'messenger').length,
      instagram: chats.filter((c) => c.platform === 'instagram').length,
      ongoing: chats.filter((c) => isChatOngoing(c.updatedAt)).length,
      takeover: chats.filter((c) => c.agentEnabled === false).length,
    };
  }, [chats]);

  // Filter chats by tab and search
  const filteredChats = useMemo(() => {
    let list = chats;

    if (activeTab === 'live') {
      list = list.filter((c) => c.chatType === 'Live' || c.platform === 'web');
    } else if (activeTab === 'messenger') {
      list = list.filter((c) => c.platform === 'messenger');
    } else if (activeTab === 'instagram') {
      list = list.filter((c) => c.platform === 'instagram');
    } else if (activeTab === 'ongoing') {
      list = list.filter((c) => isChatOngoing(c.updatedAt));
    } else if (activeTab === 'takeover') {
      list = list.filter((c) => c.agentEnabled === false);
    }

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      list = list.filter((c) => {
        const author = getChatAuthorDetails(c);
        const name = author.displayName.toLowerCase();
        const username = (author.username || '').toLowerCase();
        const email = (c.leadId?.email || c.rawWebhookPayload?.visitor?.email || '').toLowerCase();
        const phone = (c.leadId?.phoneNumber || '').toLowerCase();
        const psid = (c.senderPsid || '').toLowerCase();
        const summary = (c.chatSummary || '').toLowerCase();
        const outcome = (c.chatOutcome || '').toLowerCase();
        return (
          name.includes(q) ||
          username.includes(q) ||
          email.includes(q) ||
          phone.includes(q) ||
          psid.includes(q) ||
          summary.includes(q) ||
          outcome.includes(q)
        );
      });
    }

    return list;
  }, [chats, activeTab, searchQuery]);

  // Helper to parse transcript lines if summaryText looks like a transcript
  const renderTranscript = (summaryText: string) => {
    if (!summaryText) return <p className="text-slate-500 italic">No transcript available.</p>;

    const lines = summaryText.split('\n');
    return (
      <div className="flex flex-col gap-3 mt-3">
        {lines.map((line, idx) => {
          if (!line.trim()) return null;
          
          const isAI = line.toLowerCase().startsWith('ai agent:') || line.toLowerCase().startsWith('ai:') || line.toLowerCase().startsWith('alex') || line.toLowerCase().startsWith('emma');
          const isVisitor = line.toLowerCase().startsWith('visitor:') || line.toLowerCase().startsWith('user:') || line.toLowerCase().startsWith('customer:');
          const isAdmin = line.toLowerCase().startsWith('crm admin:') || line.toLowerCase().startsWith('admin:');
          
          if (isAI || isVisitor || isAdmin) {
             const content = line.substring(line.indexOf(':') + 1).trim();
             return (
               <div key={idx} className={`flex gap-2.5 w-full ${isVisitor ? 'justify-end' : 'justify-start'}`}>
                  {isAI && (
                    <div className="w-7 h-7 shrink-0 rounded-lg bg-gradient-to-br from-amber-500 via-amber-600 to-orange-600 flex items-center justify-center text-white font-black text-[0.6rem] shadow-xs mt-auto">
                      E
                    </div>
                  )}
                  {isAdmin && (
                    <div className="w-7 h-7 shrink-0 rounded-lg bg-indigo-600 flex items-center justify-center text-white font-black text-[0.6rem] shadow-xs mt-auto">
                      A
                    </div>
                  )}
                  <div className={`px-3.5 py-2.5 rounded-2xl text-[0.85rem] leading-relaxed max-w-[85%] ${
                    isVisitor 
                      ? 'bg-slate-900 text-white rounded-br-none' 
                      : isAdmin
                        ? 'bg-indigo-50 text-indigo-900 border border-indigo-200 rounded-bl-none'
                        : 'bg-slate-100 text-slate-800 rounded-bl-none border border-slate-200'
                  }`}>
                    {content}
                  </div>
                  {isVisitor && (
                    <div className="w-7 h-7 shrink-0 rounded-full bg-slate-200 flex items-center justify-center mt-auto">
                      <User size={13} className="text-slate-600" />
                    </div>
                  )}
               </div>
             )
          }
          
          return <p key={idx} className="text-xs text-slate-700 leading-relaxed bg-slate-50 p-2.5 rounded-xl border border-slate-100">{line}</p>;
        })}
      </div>
    );
  };

  return (
    <div className="space-y-4">
      
      {/* Controls Bar: Filter Tabs & Search */}
      <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3 bg-white p-2.5 sm:p-3 rounded-2xl border border-slate-200 shadow-xs">
        
        {/* Tab Pills */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1.5 md:pb-0 scrollbar-none flex-nowrap">
          <button
            onClick={() => setActiveTab('all')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
              activeTab === 'all'
                ? 'bg-slate-900 text-white shadow-xs'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <span>All Channels</span>
            <span className={`px-1.5 py-0.2 rounded-full text-[10px] font-extrabold ${activeTab === 'all' ? 'bg-slate-700 text-white' : 'bg-slate-200 text-slate-700'}`}>
              {counts.all}
            </span>
          </button>

          <button
            onClick={() => setActiveTab('live')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
              activeTab === 'live'
                ? 'bg-gradient-to-r from-amber-500 to-orange-600 text-white shadow-xs shadow-amber-500/20'
                : 'text-slate-600 hover:bg-amber-50 hover:text-amber-800'
            }`}
          >
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
            <span>Web Live Chat</span>
            <span className={`px-1.5 py-0.2 rounded-full text-[10px] font-extrabold ${activeTab === 'live' ? 'bg-amber-700 text-white' : 'bg-slate-200 text-slate-700'}`}>
              {counts.live}
            </span>
          </button>

          <button
            onClick={() => setActiveTab('messenger')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
              activeTab === 'messenger'
                ? 'bg-blue-600 text-white shadow-xs shadow-blue-500/20'
                : 'text-slate-600 hover:bg-blue-50 hover:text-blue-800'
            }`}
          >
            <span>Meta Messenger</span>
            <span className={`px-1.5 py-0.2 rounded-full text-[10px] font-extrabold ${activeTab === 'messenger' ? 'bg-blue-800 text-white' : 'bg-slate-200 text-slate-700'}`}>
              {counts.messenger}
            </span>
          </button>

          <button
            onClick={() => setActiveTab('instagram')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
              activeTab === 'instagram'
                ? 'bg-gradient-to-r from-pink-600 to-purple-600 text-white shadow-xs shadow-pink-500/20'
                : 'text-slate-600 hover:bg-pink-50 hover:text-pink-800'
            }`}
          >
            <InstagramIcon className="w-3.5 h-3.5" />
            <span>Instagram Direct</span>
            <span className={`px-1.5 py-0.2 rounded-full text-[10px] font-extrabold ${activeTab === 'instagram' ? 'bg-pink-900 text-white' : 'bg-slate-200 text-slate-700'}`}>
              {counts.instagram}
            </span>
          </button>

          <button
            onClick={() => setActiveTab('ongoing')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
              activeTab === 'ongoing'
                ? 'bg-sky-600 text-white shadow-xs'
                : 'text-slate-600 hover:bg-sky-50 hover:text-sky-800'
            }`}
          >
            <span className="w-2 h-2 rounded-full bg-sky-300 animate-ping" />
            <span>Active Now</span>
            <span className={`px-1.5 py-0.2 rounded-full text-[10px] font-extrabold ${activeTab === 'ongoing' ? 'bg-sky-800 text-white' : 'bg-slate-200 text-slate-700'}`}>
              {counts.ongoing}
            </span>
          </button>

          {counts.takeover > 0 && (
            <button
              onClick={() => setActiveTab('takeover')}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                activeTab === 'takeover'
                  ? 'bg-rose-600 text-white shadow-xs'
                  : 'text-rose-700 bg-rose-50 hover:bg-rose-100'
              }`}
            >
              <BotOff size={13} />
              <span>Human Takeover</span>
              <span className={`px-1.5 py-0.2 rounded-full text-[10px] font-extrabold ${activeTab === 'takeover' ? 'bg-rose-800 text-white' : 'bg-rose-200 text-rose-800'}`}>
                {counts.takeover}
              </span>
            </button>
          )}
        </div>

        {/* Actions & Search */}
        <div className="flex items-center gap-2 w-full md:w-auto">
          <button
            onClick={handleSyncNames}
            disabled={isSyncingNames}
            className="flex items-center justify-center gap-1.5 px-3 py-2 md:py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold shadow-xs disabled:opacity-50 cursor-pointer whitespace-nowrap transition-all hover:border-amber-300 shrink-0"
            title="Scan and resolve author names from Meta Graph API & transcripts"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-amber-500 ${isSyncingNames ? 'animate-spin' : ''}`} />
            <span className="hidden sm:inline">{isSyncingNames ? 'Resolving Names...' : 'Sync Author Names'}</span>
            <span className="sm:hidden">{isSyncingNames ? 'Syncing...' : 'Sync'}</span>
          </button>

          {/* Search Input */}
          <div className="relative flex-1 md:w-64">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search author, topic, ID..."
              className="w-full pl-9 pr-8 py-2 md:py-1.5 rounded-xl border border-slate-200 text-xs text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-400/40"
            />
            {searchQuery && (
              <button
                onClick={() => setSearchQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 text-xs"
              >
                ×
              </button>
            )}
          </div>
        </div>

      </div>

      {/* Sync Feedback Toast / Banner */}
      {syncFeedback && (
        <div className="p-3 bg-amber-50/80 border border-amber-200 rounded-xl text-xs font-medium text-amber-900 flex items-center justify-between animate-fadeIn">
          <span>{syncFeedback}</span>
          <button
            onClick={() => setSyncFeedback(null)}
            className="text-amber-700 hover:text-amber-900 font-bold ml-2 text-sm"
          >
            ×
          </button>
        </div>
      )}

      <PagedList items={filteredChats} getId={(c) => c._id} resetKey={`${activeTab}|${searchQuery}`} storageKey="mph_chats_page_size" itemLabel="chats">
        {(pageChats) => (
      <div className="space-y-4">
      {/* Mobile Conversation Card Feed (visible on mobile < md) */}
      <div className="block md:hidden space-y-3">
        {filteredChats.length === 0 ? (
          <div className="bg-white rounded-2xl p-8 text-center border border-slate-200 shadow-xs">
            <MessageCircle size={36} className="text-slate-300 mx-auto mb-2" />
            <p className="font-bold text-slate-700 text-sm">No chats matching your filter</p>
            <p className="text-xs text-slate-400 mt-1">
              {searchQuery ? "Try refining your search terms." : "Conversations captured will appear here."}
            </p>
          </div>
        ) : (
          pageChats.map((chat: any) => {
            const ongoing = isChatOngoing(chat.updatedAt);
            const isInstagram = chat.platform === 'instagram';
            const isMessenger = chat.platform === 'messenger';
            const authorInfo = getChatAuthorDetails(chat);
            const displayName = authorInfo.displayName;
            const profilePic = authorInfo.profilePic;
            const username = authorInfo.username;
            const summarySnippet = chat.chatSummary || chat.rawWebhookPayload?.analysis?.summary || (chat.messages && chat.messages.length > 0 ? chat.messages[chat.messages.length - 1]?.content : 'No message summary yet.');

            return (
              <div
                key={chat._id}
                onClick={() => setSelectedChat(chat)}
                className="bg-white rounded-2xl border border-slate-200/90 p-4 shadow-xs active:bg-amber-50/40 transition-all cursor-pointer relative"
              >
                {/* Top Row: Avatar, Name, Channel, and Relative Time */}
                <div className="flex items-start justify-between gap-2.5 mb-2.5">
                  <div className="flex items-center gap-2.5 min-w-0">
                    {profilePic ? (
                      <img
                        src={profilePic}
                        alt={displayName}
                        className="w-10 h-10 rounded-full object-cover ring-2 ring-slate-100 shadow-xs shrink-0"
                      />
                    ) : (
                      <div
                        className={`w-10 h-10 rounded-full flex items-center justify-center text-xs font-black text-white shadow-xs shrink-0 ${
                          isInstagram
                            ? 'bg-gradient-to-tr from-yellow-400 via-pink-500 to-purple-600'
                            : isMessenger
                            ? 'bg-gradient-to-tr from-blue-600 to-indigo-600'
                            : 'bg-gradient-to-tr from-amber-500 to-orange-600'
                        }`}
                      >
                        {displayName.charAt(0).toUpperCase()}
                      </div>
                    )}

                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="font-bold text-slate-900 text-sm truncate">{displayName}</span>
                        {ongoing && (
                          <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse shrink-0" title="Active now" />
                        )}
                      </div>
                      <div className="flex items-center gap-1.5 mt-0.5">
                        {isInstagram ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-pink-50 text-pink-700 border border-pink-200">
                            <InstagramIcon className="w-2.5 h-2.5" /> Instagram
                          </span>
                        ) : isMessenger ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-blue-50 text-blue-700 border border-blue-200">
                            <MessageCircle className="w-2.5 h-2.5" /> Messenger
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-amber-50 text-amber-700 border border-amber-200">
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" /> Web Chat
                          </span>
                        )}
                        {username && (
                          <span className="text-[10px] text-slate-400 truncate max-w-[90px]">
                            @{username}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <span className="text-[11px] font-medium text-slate-500 shrink-0 whitespace-nowrap">
                    {formatRelativeDate(chat.updatedAt || chat.createdAt)}
                  </span>
                </div>

                {/* Middle: Summary */}
                <p className="text-xs text-slate-600 line-clamp-2 leading-relaxed mb-3">
                  {summarySnippet}
                </p>

                {/* Bottom Row: Tags & Actions */}
                <div className="flex items-center justify-between pt-2.5 border-t border-slate-100 text-xs">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <FollowUpWindowBadge platform={chat.platform} messages={chat.messages} />
                    {chat.agentEnabled === false ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-extrabold bg-rose-50 text-rose-700 border border-rose-200">
                        <BotOff size={11} /> Human
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-extrabold bg-emerald-50 text-emerald-700 border border-emerald-200">
                        <Bot size={11} /> AI Advisor
                      </span>
                    )}

                    {chat.chatOutcome && (
                      <span className="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-slate-100 text-slate-700">
                        {chat.chatOutcome}
                      </span>
                    )}

                    {chat.lastSeenAt && (
                      <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-md text-[10px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200/60" title={`Author seen: ${new Date(chat.lastSeenAt).toLocaleString('en-US', { timeZone: 'America/New_York', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: true })} EST`}>
                        <CheckCheck size={11} className="text-emerald-500" /> Seen
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
                    <button
                      onClick={(e) => handleSyncSingleChat(e, chat._id)}
                      disabled={syncingSingleId === chat._id}
                      className="p-1.5 rounded-lg border border-slate-200 hover:border-amber-400 bg-white hover:bg-amber-50 text-slate-500 hover:text-amber-700 shadow-xs transition-all cursor-pointer disabled:opacity-50"
                      title="Sync profile"
                    >
                      <RefreshCw size={12} className={syncingSingleId === chat._id ? 'animate-spin text-amber-600' : ''} />
                    </button>
                    <Link
                      href={`/chats/${chat._id}`}
                      className="inline-flex items-center gap-1 px-3 py-1.5 bg-gradient-to-r from-amber-500 to-orange-600 text-white rounded-xl text-xs font-bold shadow-xs hover:opacity-95 active:scale-95 transition-all"
                    >
                      <span>Open</span>
                      <ArrowRight size={12} />
                    </Link>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Main Desktop Table (hidden on mobile, visible on md+) */}
      <div className="hidden md:block bg-white rounded-2xl shadow-sm border border-slate-200/60 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-separate border-spacing-0">
            <thead className="bg-slate-50 text-slate-500 text-[0.75rem] font-bold uppercase tracking-[0.05em]">
              <tr>
                <th className="px-6 py-4 border-b border-slate-200">Author / Channel</th>
                <th className="px-6 py-4 border-b border-slate-200">AI Summary</th>
                <th className="px-6 py-4 border-b border-slate-200">Outcome</th>
                <th className="px-6 py-4 border-b border-slate-200">Mode</th>
                <th className="px-6 py-4 border-b border-slate-200">Status</th>
                <th className="px-6 py-4 border-b border-slate-200">Date</th>
                <th className="px-6 py-4 border-b border-slate-200 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="text-[0.9rem] text-slate-700">
              {filteredChats.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-6 py-16 text-center text-slate-500">
                    <div className="flex flex-col items-center justify-center gap-3">
                      <MessageCircle size={40} className="text-slate-300" />
                      <p className="font-semibold text-slate-700 text-lg">No chats matching your filter</p>
                      <p className="text-sm text-slate-400">
                        {searchQuery ? "Try refining your search terms." : "Conversations captured from Live Chat and Messenger will appear here."}
                      </p>
                    </div>
                  </td>
                </tr>
              ) : (
                pageChats.map((chat: any) => {
                  const ongoing = isChatOngoing(chat.updatedAt);
                  const isInstagram = chat.platform === 'instagram';
                  const isMessenger = chat.platform === 'messenger';
                  const isLive = chat.chatType === 'Live' || chat.platform === 'web';
                  const authorInfo = getChatAuthorDetails(chat);
                  const displayName = authorInfo.displayName;
                  const profilePic = authorInfo.profilePic;
                  const username = authorInfo.username;

                  return (
                    <tr 
                      key={chat._id} 
                      className="hover:bg-slate-50/80 transition-colors group"
                    >
                      
                      {/* Author / Channel */}
                      <td 
                        onClick={() => setSelectedChat(chat)}
                        className="px-6 py-4 border-b border-slate-100 max-w-[240px] cursor-pointer"
                      >
                        <div className="flex items-center gap-3">
                          {profilePic ? (
                            <img
                              src={profilePic}
                              alt={displayName}
                              className="w-9 h-9 rounded-full object-cover ring-2 ring-slate-100 shadow-xs shrink-0"
                            />
                          ) : (
                            <div className={`w-9 h-9 rounded-full flex items-center justify-center text-xs font-black text-white shadow-xs shrink-0 ${
                              isInstagram 
                                ? "bg-gradient-to-tr from-yellow-400 via-pink-500 to-purple-600" 
                                : isMessenger 
                                ? "bg-gradient-to-tr from-blue-600 to-indigo-600" 
                                : "bg-gradient-to-tr from-amber-500 to-orange-600"
                            }`}>
                              {displayName.charAt(0).toUpperCase()}
                            </div>
                          )}
                          <div className="flex flex-col min-w-0">
                            <span className="font-bold text-slate-900 truncate flex items-center gap-1.5" title={displayName}>
                              {editingChatId === chat._id ? (
                                <span className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                                  <input
                                    type="text"
                                    value={editNameText}
                                    onChange={(e) => setEditNameText(e.target.value)}
                                    placeholder="Enter real name..."
                                    autoFocus
                                    className="px-2 py-0.5 border border-amber-400 rounded-lg text-xs font-semibold focus:outline-none bg-white text-slate-800 w-32 shadow-xs"
                                    onKeyDown={(e) => {
                                      if (e.key === 'Enter') handleSaveEdit(e as any, chat._id);
                                      if (e.key === 'Escape') setEditingChatId(null);
                                    }}
                                  />
                                  <button
                                    onClick={(e) => handleSaveEdit(e, chat._id)}
                                    disabled={isSavingName}
                                    className="p-1 bg-amber-500 hover:bg-amber-600 text-white rounded-md cursor-pointer shadow-xs"
                                    title="Save name"
                                  >
                                    <Check size={11} />
                                  </button>
                                  <button
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setEditingChatId(null);
                                    }}
                                    className="p-1 bg-slate-200 hover:bg-slate-300 text-slate-700 rounded-md cursor-pointer"
                                    title="Cancel"
                                  >
                                    <X size={11} />
                                  </button>
                                </span>
                              ) : (
                                <>
                                  <span className="truncate">{displayName}</span>
                                  {ongoing && (
                                    <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse shrink-0" title="Active now" />
                                  )}
                                  <button
                                    onClick={(e) => handleStartEdit(e, chat, displayName)}
                                    className="opacity-0 group-hover:opacity-100 p-0.5 text-slate-400 hover:text-slate-800 transition-opacity cursor-pointer shrink-0"
                                    title="Rename Author"
                                  >
                                    <Edit2 size={11} />
                                  </button>
                                  <button
                                    onClick={(e) => handleSyncSingleChat(e, chat._id)}
                                    disabled={syncingSingleId === chat._id}
                                    className="opacity-0 group-hover:opacity-100 p-0.5 text-slate-400 hover:text-amber-600 transition-opacity cursor-pointer shrink-0"
                                    title="Sync this profile from Meta / transcript"
                                  >
                                    <RefreshCw size={11} className={syncingSingleId === chat._id ? 'animate-spin text-amber-600' : ''} />
                                  </button>
                                </>
                              )}
                            </span>
                            <span className="text-[0.8rem] text-slate-500 truncate flex items-center gap-1.5 mt-0.5">
                              {isInstagram ? (
                                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 bg-gradient-to-r from-pink-50 to-purple-50 border border-pink-200/80 rounded-md text-[10px] font-bold text-pink-700 truncate max-w-[140px]">
                                  <InstagramIcon className="w-2.5 h-2.5 text-pink-600 shrink-0" />
                                  {username ? `@${username}` : "Instagram Direct"}
                                </span>
                              ) : isMessenger ? (
                                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 bg-blue-50 border border-blue-200/80 rounded-md text-[10px] font-bold text-blue-700 truncate max-w-[140px]">
                                  <span className="w-1.5 h-1.5 rounded-full bg-blue-500 shrink-0"></span>
                                  {username ? `@${username}` : "Meta Messenger"}
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 bg-amber-50 border border-amber-200/80 rounded-md text-[10px] font-bold text-amber-800">
                                  <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-pulse shrink-0"></span>
                                  Web Live Chat
                                </span>
                              )}
                              {chat.lastSeenAt && (
                                <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 bg-emerald-50 border border-emerald-200/80 rounded-md text-[10px] font-bold text-emerald-700 truncate" title={`Author seen: ${new Date(chat.lastSeenAt).toLocaleString('en-US', { timeZone: 'America/New_York', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: true })} EST`}>
                                  <CheckCheck size={10} className="text-emerald-500 shrink-0" />
                                  Seen
                                </span>
                              )}
                            </span>
                          </div>
                        </div>
                      </td>

                      {/* Summary */}
                      <td 
                        onClick={() => setSelectedChat(chat)}
                        className="px-6 py-4 border-b border-slate-100 max-w-[340px] cursor-pointer"
                      >
                        <div className="flex flex-col">
                          <span className="font-medium text-slate-800 line-clamp-2 text-xs leading-relaxed">
                            {chat.chatSummary || "Click to review transcript or generate AI summary."}
                          </span>
                          <span className="text-[0.7rem] font-mono text-slate-400 mt-1 truncate">
                            ID: {chat.senderPsid || chat._id}
                          </span>
                        </div>
                      </td>

                      {/* Outcome */}
                      <td 
                        onClick={() => setSelectedChat(chat)}
                        className="px-6 py-4 border-b border-slate-100 cursor-pointer"
                      >
                        {chat.chatOutcome ? (
                          <span className="px-2.5 py-1 bg-amber-50 text-amber-800 border border-amber-200/80 rounded-lg text-xs font-bold whitespace-nowrap">
                            {chat.chatOutcome}
                          </span>
                        ) : (
                          <span className="text-slate-400 italic text-xs">null</span>
                        )}
                      </td>

                      {/* Mode (Bot vs Takeover) */}
                      <td 
                        onClick={() => setSelectedChat(chat)}
                        className="px-6 py-4 border-b border-slate-100 cursor-pointer whitespace-nowrap"
                      >
                        {chat.agentEnabled === false ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 bg-rose-50 text-rose-700 border border-rose-200 rounded-lg text-xs font-bold">
                            <BotOff size={13} />
                            Takeover
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 bg-emerald-50 text-emerald-700 border border-emerald-200 rounded-lg text-xs font-bold">
                            <Bot size={13} />
                            AI Advisor
                          </span>
                        )}
                      </td>

                      {/* Status */}
                      <td 
                        onClick={() => setSelectedChat(chat)}
                        className="px-6 py-4 border-b border-slate-100 cursor-pointer whitespace-nowrap"
                      >
                        {ongoing ? (
                          <span className="inline-flex items-center gap-1.5 px-3 py-1 bg-sky-50 text-sky-800 border border-sky-200/60 rounded-full text-xs font-semibold">
                            <span className="w-1.5 h-1.5 rounded-full bg-sky-500 animate-pulse" />
                            Ongoing
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-3 py-1 bg-slate-100 text-slate-700 border border-slate-200 rounded-full text-xs font-semibold">
                            <CheckCircle size={12} className="text-slate-500" />
                            Completed
                          </span>
                        )}
                        <div className="mt-1.5">
                          <FollowUpWindowBadge platform={chat.platform} messages={chat.messages} />
                        </div>
                      </td>

                      {/* Date */}
                      <td 
                        onClick={() => setSelectedChat(chat)}
                        className="px-6 py-4 border-b border-slate-100 whitespace-nowrap cursor-pointer"
                      >
                        <span className="font-medium text-slate-600 text-xs">
                          {formatRelativeDate(chat.updatedAt || chat.createdAt)}
                        </span>
                      </td>

                      {/* Actions */}
                      <td className="px-6 py-4 border-b border-slate-100 text-right whitespace-nowrap">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            onClick={(e) => handleSyncSingleChat(e, chat._id)}
                            disabled={syncingSingleId === chat._id}
                            className="p-1.5 rounded-lg border border-slate-200 hover:border-amber-400 bg-white hover:bg-amber-50 text-slate-500 hover:text-amber-700 shadow-xs transition-all cursor-pointer disabled:opacity-50"
                            title="Sync this profile from Meta / Transcripts"
                          >
                            <RefreshCw size={13} className={syncingSingleId === chat._id ? 'animate-spin text-amber-600' : ''} />
                          </button>
                          <Link
                            href={`/chats/${chat._id}`}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-slate-200 text-slate-700 hover:text-amber-700 hover:border-amber-400 text-xs font-bold shadow-xs hover:bg-amber-50/50 transition-all cursor-pointer"
                          >
                            <span>Open Chat</span>
                            <ArrowRight className="w-3 h-3" />
                          </Link>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      </div>
        )}
      </PagedList>

      {/* Side Slide-Over Panel for Quick Overview */}
      {selectedChat && (
        <>
          {/* Overlay */}
          <div 
            className="fixed inset-0 bg-slate-900/30 backdrop-blur-xs z-40 transition-opacity"
            onClick={() => setSelectedChat(null)}
          />
          
          {/* Panel */}
          <div className="fixed inset-y-0 right-0 w-full sm:max-w-md bg-white shadow-2xl z-50 flex flex-col transform transition-transform duration-300 ease-in-out border-l border-slate-200">
            {/* Panel Header */}
            {(() => {
              const selectedAuthor = getChatAuthorDetails(selectedChat);
              return (
                <div className="px-4 sm:px-6 py-4 sm:py-5 border-b border-slate-100 flex items-center justify-between bg-slate-50/60">
                  <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
                    {selectedAuthor.profilePic ? (
                      <img
                        src={selectedAuthor.profilePic}
                        alt={selectedAuthor.displayName}
                        className="w-10 h-10 sm:w-11 sm:h-11 rounded-full object-cover ring-2 ring-amber-500/30 shadow-md shrink-0"
                      />
                    ) : (
                      <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-full bg-gradient-to-br from-amber-500 via-amber-600 to-orange-600 flex items-center justify-center text-white font-black text-sm shadow-md shadow-amber-500/20 shrink-0">
                        {selectedAuthor.displayName.charAt(0).toUpperCase()}
                      </div>
                    )}
                    <div className="min-w-0">
                      <h2 className="text-sm sm:text-base font-extrabold text-slate-900 leading-tight truncate">
                        {selectedAuthor.displayName}
                      </h2>
                      <p className="text-[0.7rem] sm:text-[0.75rem] font-medium text-slate-500 flex items-center gap-1.5 mt-0.5">
                        <Clock size={12} /> {`${new Date(selectedChat.createdAt).toLocaleString('en-US', { timeZone: 'America/New_York', month: 'short', day: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: true })} EST`}
                        {selectedAuthor.username && (
                          <span className="text-indigo-600 font-bold truncate">
                            {selectedAuthor.username.startsWith('@') ? selectedAuthor.username : `@${selectedAuthor.username}`}
                          </span>
                        )}
                      </p>
                    </div>
                  </div>
                  <button 
                    onClick={() => setSelectedChat(null)}
                    className="p-2 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-full transition-colors cursor-pointer shrink-0"
                  >
                    <X size={20} />
                  </button>
                </div>
              );
            })()}

            {/* Dedicated Page Button Banner */}
            <div className="p-3 sm:p-4 bg-amber-50/70 border-b border-amber-200/60 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <div>
                <span className="text-xs font-black text-amber-950 block">Live Chat Intelligence & Takeover</span>
                <span className="text-[11px] text-slate-600">Reply live, pause AI advisor, or trigger voice call</span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => handleSyncSingleChat(null, selectedChat._id)}
                  disabled={syncingSingleId === selectedChat._id}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white border border-amber-300 hover:border-amber-400 text-amber-900 rounded-lg text-xs font-bold shadow-xs hover:bg-amber-100/60 transition-all cursor-pointer disabled:opacity-50"
                  title="Sync profile details from Meta Graph API & transcripts"
                >
                  <RefreshCw className={`w-3 h-3 text-amber-700 ${syncingSingleId === selectedChat._id ? 'animate-spin' : ''}`} />
                  <span>{syncingSingleId === selectedChat._id ? 'Syncing...' : 'Sync Profile'}</span>
                </button>
                <Link
                  href={`/chats/${selectedChat._id}`}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-gradient-to-r from-amber-500 to-orange-600 text-white rounded-lg text-xs font-bold shadow-xs hover:opacity-90 transition-all cursor-pointer"
                >
                  <span>Live Room</span>
                  <ExternalLink className="w-3 h-3" />
                </Link>
              </div>
            </div>

            {/* Panel Content */}
            <div className="flex-1 overflow-y-auto p-4 sm:p-6 scroll-smooth space-y-5 sm:space-y-6">
              
              {/* Meta Info */}
              <div className="grid grid-cols-2 gap-3">
                <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-200/60">
                  <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block mb-1">Channel</span>
                  <span className="inline-flex items-center gap-1 text-xs font-bold capitalize text-slate-800">
                    {selectedChat.platform === 'instagram' ? 'Instagram Direct' : selectedChat.platform === 'messenger' ? 'Messenger' : 'Web Live'}
                  </span>
                </div>
                <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-200/60">
                  <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block mb-1">Bot Mode</span>
                  <span className={`text-xs font-bold ${selectedChat.agentEnabled === false ? 'text-rose-700' : 'text-emerald-700'}`}>
                    {selectedChat.agentEnabled === false ? 'Human Takeover' : 'AI Auto-Reply'}
                  </span>
                </div>
              </div>

              {/* Summary */}
              {selectedChat.chatSummary && (
                <div>
                  <h3 className="text-[11px] font-bold text-slate-400 uppercase tracking-wider mb-2">
                    Executive Summary
                  </h3>
                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/60 text-xs text-slate-700 leading-relaxed font-medium">
                    {selectedChat.chatSummary}
                  </div>
                </div>
              )}

              {/* Transcript */}
              <div>
                <h3 className="text-[11px] font-bold text-slate-400 uppercase tracking-wider mb-2 flex items-center gap-1.5">
                  <MessageCircle size={13} /> Transcript Feed
                </h3>
                {renderTranscript(
                  Array.isArray(selectedChat.messages) && selectedChat.messages.length > 0
                    ? selectedChat.messages
                        .map(
                          (m: any) =>
                            `${m.role === 'admin' ? 'CRM Admin' : m.role === 'user' ? 'Customer' : 'AI Advisor'}: ${m.content || m.text || ''}`
                        )
                        .join('\n')
                    : selectedChat.chatSummary || ''
                )}
              </div>

            </div>
          </div>
        </>
      )}
    </div>
  );
}
