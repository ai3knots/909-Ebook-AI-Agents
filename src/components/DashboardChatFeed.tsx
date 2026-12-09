'use client';

import React, { useState, useMemo } from 'react';
import Link from 'next/link';
import {
  MessageCircle,
  PhoneCall,
  Bot,
  BotOff,
  ArrowRight,
  ExternalLink,
  Sparkles,
  Clock,
  User,
  ShieldAlert,
  Check,
  CheckCheck,
} from 'lucide-react';
import { getChatAuthorDetails } from '@/lib/authorName';

export interface DashboardChatFeedProps {
  initialChats: any[];
}

export default function DashboardChatFeed({ initialChats = [] }: DashboardChatFeedProps) {
  const [selectedFilter, setSelectedFilter] = useState<'all' | 'messenger' | 'instagram' | 'takeover'>('all');

  // Compute counts for tabs
  const counts = useMemo(() => {
    return {
      all: initialChats.length,
      messenger: initialChats.filter((c) => c.platform === 'messenger').length,
      instagram: initialChats.filter((c) => c.platform === 'instagram').length,
      takeover: initialChats.filter((c) => c.agentEnabled === false).length,
    };
  }, [initialChats]);

  // Filtered list
  const filteredChats = useMemo(() => {
    if (selectedFilter === 'messenger') {
      return initialChats.filter((c) => c.platform === 'messenger');
    }
    if (selectedFilter === 'instagram') {
      return initialChats.filter((c) => c.platform === 'instagram');
    }
    if (selectedFilter === 'takeover') {
      return initialChats.filter((c) => c.agentEnabled === false);
    }
    return initialChats;
  }, [initialChats, selectedFilter]);

  // Helper for platform badge
  const renderPlatformBadge = (platform?: string) => {
    if (platform === 'messenger') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-50 text-blue-700 border border-blue-200">
          <span className="w-1.5 h-1.5 rounded-full bg-blue-500"></span>
          Messenger
        </span>
      );
    }
    if (platform === 'instagram') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-fuchsia-50 text-fuchsia-700 border border-fuchsia-200">
          <span className="w-1.5 h-1.5 rounded-full bg-gradient-to-tr from-amber-500 via-rose-500 to-purple-600"></span>
          Instagram
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 text-amber-700 border border-amber-200">
        <span className="w-1.5 h-1.5 rounded-full bg-amber-500"></span>
        Live Chat
      </span>
    );
  };

  return (
    <div className="bg-white rounded-2xl shadow-xs border border-slate-200 overflow-hidden p-4 sm:p-6 md:p-7 space-y-4">
      {/* Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 pb-3 border-b border-slate-100">
        <div>
          <div className="flex items-center gap-2">
            <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-amber-500 to-orange-600 flex items-center justify-center text-white shadow-xs">
              <MessageCircle size={15} />
            </div>
            <h3 className="text-base sm:text-[1.15rem] font-bold text-slate-900 tracking-tight">
              Live Conversations Hub
            </h3>
          </div>
          <p className="text-xs text-slate-500 mt-1">
            Real-time inbound chats from Meta Messenger, Instagram Direct, and Web.
          </p>
        </div>

        <Link
          href="/chats"
          className="inline-flex items-center gap-1.5 text-xs font-bold text-amber-600 hover:text-amber-700 bg-amber-50 hover:bg-amber-100/70 border border-amber-200/60 px-3 py-1.5 rounded-xl transition-all active:scale-95"
        >
          <span>All Conversations</span>
          <ArrowRight size={13} />
        </Link>
      </div>

      {/* Filter Tabs */}
      <div className="flex items-center gap-1.5 sm:gap-2 overflow-x-auto pb-1 no-scrollbar text-xs">
        <button
          onClick={() => setSelectedFilter('all')}
          className={`px-3 py-1.5 rounded-xl font-bold transition-all cursor-pointer flex-shrink-0 flex items-center gap-1.5 ${
            selectedFilter === 'all'
              ? 'bg-slate-900 text-white shadow-xs'
              : 'bg-slate-100 text-slate-600 hover:bg-slate-200/70'
          }`}
        >
          <span>All</span>
          <span className={`px-1.5 py-0.2 rounded-full text-[10px] ${selectedFilter === 'all' ? 'bg-white/20 text-white' : 'bg-slate-200 text-slate-700'}`}>
            {counts.all}
          </span>
        </button>

        <button
          onClick={() => setSelectedFilter('takeover')}
          className={`px-3 py-1.5 rounded-xl font-bold transition-all cursor-pointer flex-shrink-0 flex items-center gap-1.5 ${
            selectedFilter === 'takeover'
              ? 'bg-rose-600 text-white shadow-xs'
              : counts.takeover > 0
              ? 'bg-rose-50 text-rose-700 border border-rose-200 hover:bg-rose-100/70'
              : 'bg-slate-100 text-slate-600 hover:bg-slate-200/70'
          }`}
        >
          <BotOff size={13} />
          <span>Human Takeover</span>
          <span className={`px-1.5 py-0.2 rounded-full text-[10px] ${selectedFilter === 'takeover' ? 'bg-white/25 text-white' : 'bg-rose-200 text-rose-900'}`}>
            {counts.takeover}
          </span>
        </button>

        <button
          onClick={() => setSelectedFilter('messenger')}
          className={`px-3 py-1.5 rounded-xl font-bold transition-all cursor-pointer flex-shrink-0 flex items-center gap-1.5 ${
            selectedFilter === 'messenger'
              ? 'bg-blue-600 text-white shadow-xs'
              : 'bg-slate-100 text-slate-600 hover:bg-slate-200/70'
          }`}
        >
          <span>Messenger</span>
          <span className={`px-1.5 py-0.2 rounded-full text-[10px] ${selectedFilter === 'messenger' ? 'bg-white/20 text-white' : 'bg-slate-200 text-slate-700'}`}>
            {counts.messenger}
          </span>
        </button>

        <button
          onClick={() => setSelectedFilter('instagram')}
          className={`px-3 py-1.5 rounded-xl font-bold transition-all cursor-pointer flex-shrink-0 flex items-center gap-1.5 ${
            selectedFilter === 'instagram'
              ? 'bg-fuchsia-600 text-white shadow-xs'
              : 'bg-slate-100 text-slate-600 hover:bg-slate-200/70'
          }`}
        >
          <span>Instagram</span>
          <span className={`px-1.5 py-0.2 rounded-full text-[10px] ${selectedFilter === 'instagram' ? 'bg-white/20 text-white' : 'bg-slate-200 text-slate-700'}`}>
            {counts.instagram}
          </span>
        </button>
      </div>

      {/* Conversations Grid */}
      {filteredChats.length === 0 ? (
        <div className="py-10 text-center text-slate-500 text-sm bg-slate-50/60 rounded-xl border border-dashed border-slate-200">
          No conversations found in this filter.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 sm:gap-4">
          {filteredChats.slice(0, 6).map((chat) => {
            const author = getChatAuthorDetails(chat);
            const messages = Array.isArray(chat.messages) ? chat.messages : [];
            const lastMessage = messages[messages.length - 1];
            const lastText = lastMessage?.content || chat.chatSummary || 'Conversation active';
            const isHumanTakeover = chat.agentEnabled === false;
            const phoneNumber = chat.leadId?.phoneNumber;
            const stage = chat.conversationStage || 'INITIAL_ENGAGEMENT';

            return (
              <div
                key={chat._id}
                className={`group p-4 rounded-xl border transition-all duration-200 flex flex-col justify-between gap-3 ${
                  isHumanTakeover
                    ? 'bg-rose-50/30 border-rose-200/90 hover:border-rose-300 hover:shadow-xs'
                    : 'bg-white border-slate-200 hover:border-slate-300 hover:shadow-sm'
                }`}
              >
                {/* Top Row: Author & Badges */}
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    {author.profilePic ? (
                      <img
                        src={author.profilePic}
                        alt={author.displayName}
                        className="w-9 h-9 rounded-full object-cover border border-slate-200 flex-shrink-0"
                      />
                    ) : (
                      <div className="w-9 h-9 rounded-full bg-gradient-to-br from-slate-700 to-slate-900 text-white flex items-center justify-center font-bold text-xs flex-shrink-0">
                        {author.displayName.charAt(0).toUpperCase()}
                      </div>
                    )}
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <Link
                          href={`/chats/${chat._id}`}
                          className="font-bold text-slate-900 text-sm hover:text-amber-600 transition-colors truncate"
                        >
                          {author.displayName}
                        </Link>
                      </div>
                      <div className="flex items-center gap-1.5 mt-0.5">
                        {renderPlatformBadge(chat.platform)}
                        {isHumanTakeover ? (
                          <span className="inline-flex items-center gap-1 text-[10px] font-bold text-rose-700 bg-rose-100/80 px-2 py-0.2 rounded-full border border-rose-200/70">
                            <BotOff size={11} />
                            Takeover Active
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.2 rounded-full border border-emerald-200/60">
                            <Bot size={11} />
                            AI Active
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <span className="text-[10px] text-slate-400 flex items-center gap-1 flex-shrink-0">
                    <Clock size={11} />
                    {new Date(chat.updatedAt || chat.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                  </span>
                </div>

                {/* Message Excerpt Snippet */}
                <div className="bg-slate-50/80 group-hover:bg-slate-100/60 p-2.5 rounded-lg border border-slate-100 text-xs text-slate-600 leading-relaxed">
                  <div className="flex items-start justify-between gap-2">
                    <p className="line-clamp-2 flex-1">
                      <span className="font-semibold text-slate-700 mr-1.5">
                        {lastMessage?.role === 'user' ? 'Author:' : lastMessage?.role === 'admin' ? 'Team:' : 'Advisor:'}
                      </span>
                      {lastText}
                    </p>
                    {lastMessage && lastMessage.role !== 'user' && (
                      chat.lastSeenAt && lastMessage.timestamp && new Date(lastMessage.timestamp).getTime() <= new Date(chat.lastSeenAt).getTime() ? (
                        <span className="inline-flex items-center gap-0.5 text-[10px] text-emerald-600 font-bold shrink-0 bg-emerald-50 px-1.5 py-0.5 rounded border border-emerald-200/50" title="Seen by author">
                          <CheckCheck size={11} className="text-emerald-500" /> Seen
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-0.5 text-[10px] text-slate-400 font-medium shrink-0" title="Sent">
                          <Check size={11} /> Sent
                        </span>
                      )
                    )}
                  </div>
                </div>

                {/* Footer: Stage & Action Buttons */}
                <div className="flex items-center justify-between pt-2 border-t border-slate-100 text-xs">
                  <span className="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-slate-100 text-slate-600 uppercase tracking-wider">
                    {stage.replace(/_/g, ' ')}
                  </span>

                  <div className="flex items-center gap-2">
                    {phoneNumber && (
                      <a
                        href={`tel:${phoneNumber}`}
                        title={`Call ${phoneNumber}`}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700 hover:bg-emerald-100 border border-emerald-200 text-xs font-semibold transition-all active:scale-95"
                      >
                        <PhoneCall size={12} />
                        <span className="hidden sm:inline">Call</span>
                      </a>
                    )}

                    <Link
                      href={`/chats/${chat._id}`}
                      className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-amber-500 hover:bg-amber-600 text-white text-xs font-bold shadow-xs hover:shadow-sm transition-all active:scale-95"
                    >
                      <span>Open Chat</span>
                      <ArrowRight size={12} />
                    </Link>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
