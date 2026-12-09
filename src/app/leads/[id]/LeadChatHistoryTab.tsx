"use client";

import React, { useState, useRef, useEffect } from "react";
import Link from "next/link";
import { 
  MessageCircle, 
  ExternalLink, 
  Sparkles, 
  Clock, 
  Layers, 
  AlertCircle,
  CheckCircle,
  MessageSquare
} from "lucide-react";
import ChatMessageItem from "@/app/chats/[id]/components/ChatMessageItem";
import ChatFlowTracePanel from "./ChatFlowTracePanel";

interface LeadChatHistoryTabProps {
  chats: any[];
  lead: any;
}

export default function LeadChatHistoryTab({ chats, lead }: LeadChatHistoryTabProps) {
  const [selectedChatIndex, setSelectedChatIndex] = useState(0);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const activeChat = chats && chats.length > 0 ? chats[selectedChatIndex] || chats[0] : null;

  useEffect(() => {
    // Scroll to bottom of message list on chat selection
    if (messagesEndRef.current) {
      messagesEndRef.current.scrollIntoView({ behavior: "smooth" });
    }
  }, [selectedChatIndex, activeChat]);

  if (!chats || chats.length === 0) {
    return (
      <div className="text-center py-16 px-4 bg-slate-50/80 rounded-2xl border border-dashed border-slate-200">
        <div className="w-12 h-12 rounded-2xl bg-amber-100 text-amber-700 flex items-center justify-center mx-auto mb-3 shadow-xs">
          <MessageCircle size={22} />
        </div>
        <h3 className="text-sm font-extrabold text-slate-800 mb-1">No Chat Messages Found</h3>
        <p className="text-xs text-slate-500 max-w-md mx-auto leading-relaxed">
          No live chat, Meta Messenger, or Instagram Direct transcripts are linked to this lead. This record may have been manually created or imported via batch CSV.
        </p>
      </div>
    );
  }

  const messages = activeChat?.messages || [];
  const authorName = `${lead.firstName || ""} ${lead.lastName || ""}`.trim() || "Author";
  const profilePic = lead.profilePic || activeChat?.profilePic || null;
  const platform = activeChat?.platform || "web";
  const stage = activeChat?.conversationStage || "INITIAL_ENGAGEMENT";
  const outcome = activeChat?.chatOutcome;
  const summary = activeChat?.chatSummary || activeChat?.rawWebhookPayload?.analysis?.summary;

  return (
    <div className="space-y-4">
      {/* Multi-Session Selector (if multiple chat sessions exist) */}
      {chats.length > 1 && (
        <div className="flex items-center gap-2 overflow-x-auto pb-2 border-b border-slate-100">
          <span className="text-[11px] font-bold text-slate-400 shrink-0 uppercase tracking-wider">
            Chat Sessions ({chats.length}):
          </span>
          {chats.map((chat: any, idx: number) => {
            const isSelected = idx === selectedChatIndex;
            const chatDate = new Date(chat.createdAt || chat.updatedAt).toLocaleDateString("en-US", {
              month: "short",
              day: "numeric",
              hour: "2-digit",
              minute: "2-digit",
            });
            const msgCount = (chat.messages || []).length;
            const plat = chat.platform || "web";

            return (
              <button
                key={chat._id || idx}
                onClick={() => setSelectedChatIndex(idx)}
                className={`flex items-center gap-2 px-3 py-1.5 rounded-xl text-xs font-bold transition-all shrink-0 border ${
                  isSelected
                    ? "bg-amber-500 text-white border-amber-500 shadow-sm shadow-amber-500/20"
                    : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
                }`}
              >
                <span className="capitalize">{plat}</span>
                <span className={isSelected ? "text-amber-100 font-normal" : "text-slate-400 font-normal"}>
                  • {chatDate} ({msgCount})
                </span>
              </button>
            );
          })}
        </div>
      )}

      {/* Active Session Meta & Action Bar */}
      <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 flex-wrap">
          {/* Platform Badge */}
          {platform === "instagram" ? (
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-extrabold bg-gradient-to-r from-pink-50 to-purple-50 text-pink-700 border border-pink-200 shadow-2xs">
              <span className="w-1.5 h-1.5 rounded-full bg-pink-500" />
              Instagram Direct
            </span>
          ) : platform === "messenger" ? (
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-extrabold bg-blue-50 text-blue-700 border border-blue-200 shadow-2xs">
              <span className="w-1.5 h-1.5 rounded-full bg-blue-500" />
              Meta Messenger
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-extrabold bg-amber-50 text-amber-800 border border-amber-200 shadow-2xs">
              <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-pulse" />
              Website Live Chat
            </span>
          )}

          {/* Stage Badge */}
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-bold bg-white border border-slate-200 text-slate-700 shadow-2xs">
            <Layers size={13} className="text-amber-600" />
            Stage: {stage.replace(/_/g, " ")}
          </span>

          {/* Outcome Tag */}
          {outcome && (
            <span className="px-2.5 py-1 rounded-lg text-xs font-extrabold bg-emerald-50 text-emerald-700 border border-emerald-200 shadow-2xs">
              {outcome}
            </span>
          )}
        </div>

        {/* Link to Full Chat Inbox */}
        {activeChat?._id && (
          <Link
            href={`/chats/${activeChat._id}`}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-white border border-slate-200 text-xs font-bold text-slate-700 hover:text-amber-600 hover:border-amber-300 transition-colors shadow-2xs group"
          >
            <span>Open in Full Inbox</span>
            <ExternalLink size={13} className="text-slate-400 group-hover:text-amber-600 transition-colors" />
          </Link>
        )}
      </div>

      {/* AI Chat Summary Card (if present) */}
      {summary && (
        <div className="p-4 bg-gradient-to-br from-amber-50/80 via-white to-orange-50/50 border border-amber-200/80 rounded-2xl shadow-xs space-y-1.5">
          <div className="flex items-center gap-2 text-xs font-black uppercase tracking-wider text-amber-900">
            <Sparkles size={15} className="text-amber-600" />
            AI Chat Conversation Summary
          </div>
          <p className="text-xs text-slate-700 font-medium leading-relaxed">
            {summary}
          </p>
        </div>
      )}

      <ChatFlowTracePanel trace={activeChat?.stageTrace} />

      {/* Turn-by-Turn Message Transcript Container */}
      <div className="border border-slate-200 rounded-2xl overflow-hidden shadow-xs bg-white">
        <div className="p-3.5 bg-slate-50/90 border-b border-slate-200 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <MessageSquare size={16} className="text-amber-600" />
            <span className="text-xs font-extrabold text-slate-800">
              Turn-by-Turn Dialogue ({messages.length} message{messages.length === 1 ? "" : "s"})
            </span>
          </div>
          <span className="text-[11px] font-medium text-slate-400">
            {activeChat?.createdAt
              ? `Started on ${new Date(activeChat.createdAt).toLocaleDateString("en-US", { month: "short", day: "numeric" })} at ${new Date(activeChat.createdAt).toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit" })}`
              : ""}
          </span>
        </div>

        <div className="p-4 sm:p-5 space-y-4 max-h-[520px] overflow-y-auto bg-slate-50/40">
          {messages.length === 0 ? (
            <div className="text-center py-12 text-slate-400 text-xs font-medium">
              No messages recorded in this session.
            </div>
          ) : (
            messages.map((msg: any, idx: number) => (
              <ChatMessageItem
                key={`${msg.timestamp || idx}-${idx}`}
                message={msg}
                authorName={authorName}
                profilePic={profilePic}
                platform={platform}
              />
            ))
          )}
          <div ref={messagesEndRef} />
        </div>
      </div>
    </div>
  );
}
