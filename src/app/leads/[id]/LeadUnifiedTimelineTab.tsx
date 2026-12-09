"use client";

import React from "react";
import Link from "next/link";
import { 
  MessageCircle, 
  PhoneCall, 
  Clock, 
  PlayCircle, 
  Calendar, 
  CheckCircle2, 
  AlertCircle,
  Sparkles,
  ArrowRight,
  UserCheck,
  Mail
} from "lucide-react";

interface LeadUnifiedTimelineTabProps {
  lead: any;
  logs: any[];
  chats: any[];
  onSelectTab: (tab: "chat" | "timeline" | "emails" | "unified" | "raw") => void;
}

interface TimelineItem {
  id: string;
  type: "chat" | "call" | "email" | "lead_created";
  timestamp: string;
  data: any;
}

export default function LeadUnifiedTimelineTab({
  lead,
  logs,
  chats,
  onSelectTab,
}: LeadUnifiedTimelineTabProps) {
  // Aggregate items into a unified chronologically sorted timeline
  const items: TimelineItem[] = [];

  // 1. Lead creation milestone
  if (lead.createdAt) {
    items.push({
      id: `lead-create-${lead._id}`,
      type: "lead_created",
      timestamp: lead.createdAt,
      data: {
        source: lead.source || (lead.senderPsid ? "social_chat" : "manual"),
        bookTopic: lead.bookTopic,
        writingStage: lead.writingStage,
      },
    });
  }

  // 2. Chat sessions
  if (Array.isArray(chats)) {
    chats.forEach((chat, idx) => {
      items.push({
        id: `chat-${chat._id || idx}`,
        type: "chat",
        timestamp: chat.createdAt || chat.updatedAt || new Date().toISOString(),
        data: chat,
      });
    });
  }

  // 3. Voice calls
  if (Array.isArray(logs)) {
    logs.forEach((log, idx) => {
      items.push({
        id: `call-${log._id || idx}`,
        type: "call",
        timestamp: log.createdAt || log.updatedAt || new Date().toISOString(),
        data: log,
      });
    });
  }

  // 4. Sent Emails
  const seenEmailKeys = new Set<string>();
  if (Array.isArray(lead?.emailHistory)) {
    lead.emailHistory.forEach((em: any, idx: number) => {
      const key = `${em.subject}_${em.recipientEmail}`;
      seenEmailKeys.add(key);
      items.push({
        id: `email-${em._id || idx}`,
        type: "email",
        timestamp: em.sentAt || new Date().toISOString(),
        data: em,
      });
    });
  }
  if (Array.isArray(chats)) {
    chats.forEach((c: any, idx: number) => {
      const d = c?.followUpEmailDraft;
      if (d?.status === "sent" && d?.subject) {
        const key = `${d.subject}_${d.recipientEmail}`;
        if (!seenEmailKeys.has(key)) {
          seenEmailKeys.add(key);
          items.push({
            id: `chat-email-${c._id || idx}`,
            type: "email",
            timestamp: d.sentAt || c.updatedAt || new Date().toISOString(),
            data: d,
          });
        }
      }
    });
  }

  // Sort descending by timestamp
  items.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());

  if (items.length === 0) {
    return (
      <div className="text-center py-16 px-4 bg-slate-50/80 rounded-2xl border border-dashed border-slate-200">
        <Clock size={24} className="text-slate-400 mx-auto mb-2" />
        <h3 className="text-sm font-extrabold text-slate-800">No Activity Recorded</h3>
        <p className="text-xs text-slate-500 mt-1">There are no chat messages or voice call attempts recorded for this author.</p>
      </div>
    );
  }

  return (
    <div className="relative pl-6 sm:pl-8 space-y-8 before:absolute before:left-3 sm:before:left-3.5 before:top-3 before:bottom-3 before:w-0.5 before:bg-slate-200">
      {items.map((item, idx) => {
        const itemDate = new Date(item.timestamp);
        const formattedDate = itemDate.toLocaleDateString("en-US", {
          month: "short",
          day: "numeric",
          year: "numeric",
        });
        const formattedTime = itemDate.toLocaleTimeString("en-US", {
          hour: "2-digit",
          minute: "2-digit",
        });

        if (item.type === "chat") {
          const chat = item.data;
          const msgCount = (chat?.messages || []).length;
          const plat = chat?.platform || "web";
          const summary = chat?.chatSummary || chat?.rawWebhookPayload?.analysis?.summary;

          return (
            <div key={item.id} className="relative group">
              {/* Timeline marker */}
              <div className="absolute -left-[30px] sm:-left-[38px] top-1.5 w-6 h-6 rounded-full bg-amber-500 text-white flex items-center justify-center ring-4 ring-white shadow-xs">
                <MessageCircle size={13} />
              </div>

              {/* Card content */}
              <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs hover:border-amber-300 transition-all space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-extrabold text-slate-900">
                      Chat Conversation
                    </span>
                    <span className="text-[11px] font-bold capitalize px-2 py-0.5 rounded-md bg-amber-50 text-amber-800 border border-amber-200">
                      {plat}
                    </span>
                    <span className="text-xs text-slate-400 font-medium">
                      • {formattedDate} at {formattedTime}
                    </span>
                  </div>

                  <button
                    onClick={() => onSelectTab("chat")}
                    className="inline-flex items-center gap-1 text-xs font-bold text-amber-600 hover:text-amber-700 transition-colors"
                  >
                    <span>View Transcript ({msgCount})</span>
                    <ArrowRight size={13} />
                  </button>
                </div>

                {summary ? (
                  <p className="text-xs text-slate-600 font-medium leading-relaxed bg-slate-50 p-3 rounded-xl border border-slate-100">
                    <strong className="text-slate-800">Summary:</strong> {summary}
                  </p>
                ) : (
                  <p className="text-xs text-slate-500 font-medium">
                    Interaction with {msgCount} messages exchanged. Conversation completed in stage:{" "}
                    <span className="font-bold text-slate-700">{chat.conversationStage || "INITIAL_ENGAGEMENT"}</span>.
                  </p>
                )}
              </div>
            </div>
          );
        }

        if (item.type === "email") {
          const em = item.data;
          return (
            <div key={item.id} className="relative group">
              <div className="absolute -left-[30px] sm:-left-[38px] top-1.5 w-6 h-6 rounded-full bg-indigo-600 text-white flex items-center justify-center ring-4 ring-white shadow-xs">
                <Mail size={12} />
              </div>

              <div className="bg-white rounded-2xl border border-indigo-200/80 p-5 shadow-xs hover:border-indigo-300 transition-all space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-xs font-extrabold text-slate-900">
                      Email Sent to Client
                    </span>
                    {em.scenario && (
                      <span className="text-[11px] font-bold uppercase px-2 py-0.5 rounded-md bg-indigo-50 text-indigo-800 border border-indigo-200">
                        {String(em.scenario).replace(/_/g, " ")}
                      </span>
                    )}
                    <span className="text-xs text-slate-400 font-medium">
                      • {formattedDate} at {formattedTime}
                    </span>
                  </div>

                  <button
                    onClick={() => onSelectTab("emails")}
                    className="inline-flex items-center gap-1 text-xs font-bold text-indigo-600 hover:text-indigo-700 transition-colors"
                  >
                    <span>View Email</span>
                    <ArrowRight size={13} />
                  </button>
                </div>

                <p className="text-xs font-bold text-slate-800">
                  Subject: {em.subject}
                </p>
                {em.body && (
                  <p className="text-xs text-slate-600 font-medium leading-relaxed bg-slate-50 p-3 rounded-xl border border-slate-100 line-clamp-3">
                    {em.body}
                  </p>
                )}
              </div>
            </div>
          );
        }

        if (item.type === "call") {
          const log = item.data;
          const isCompleted = ["completed", "done"].includes((log.callStatus || "").toLowerCase());
          const isFailed = ["failed", "canceled", "error"].includes((log.callStatus || "").toLowerCase());

          return (
            <div key={item.id} className="relative group">
              {/* Timeline marker */}
              <div
                className={`absolute -left-[30px] sm:-left-[38px] top-1.5 w-6 h-6 rounded-full text-white flex items-center justify-center ring-4 ring-white shadow-xs ${
                  isCompleted ? "bg-emerald-500" : isFailed ? "bg-red-500" : "bg-sky-500"
                }`}
              >
                <PhoneCall size={12} />
              </div>

              {/* Card content */}
              <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs hover:border-slate-300 transition-all space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-extrabold text-slate-900">
                      Outbound Voice Call
                    </span>
                    <span
                      className={`text-[11px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full border ${
                        isCompleted
                          ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                          : isFailed
                          ? "bg-red-50 text-red-700 border-red-200"
                          : "bg-sky-50 text-sky-700 border-sky-200"
                      }`}
                    >
                      {log.callStatus}
                    </span>
                    <span className="text-xs text-slate-400 font-medium">
                      • {formattedDate} at {formattedTime}
                    </span>
                  </div>

                  <button
                    onClick={() => onSelectTab("timeline")}
                    className="inline-flex items-center gap-1 text-xs font-bold text-slate-600 hover:text-slate-900 transition-colors"
                  >
                    <span>View Call Details</span>
                    <ArrowRight size={13} />
                  </button>
                </div>

                {log.callSummary && (
                  <div className="text-xs text-slate-700 leading-relaxed font-medium bg-slate-50 p-3 rounded-xl border border-slate-100">
                    {log.callSummary}
                  </div>
                )}

                {log.elevenlabsConversationId && (
                  <div className="pt-1">
                    <audio
                      controls
                      className="w-full h-8 rounded-full"
                      src={`/api/conversations/${log.elevenlabsConversationId}/audio`}
                    >
                      Your browser does not support audio playback.
                    </audio>
                  </div>
                )}
              </div>
            </div>
          );
        }

        if (item.type === "lead_created") {
          return (
            <div key={item.id} className="relative group">
              {/* Timeline marker */}
              <div className="absolute -left-[30px] sm:-left-[38px] top-1.5 w-6 h-6 rounded-full bg-slate-800 text-white flex items-center justify-center ring-4 ring-white shadow-xs">
                <UserCheck size={12} />
              </div>

              {/* Card content */}
              <div className="bg-slate-50/70 rounded-2xl border border-slate-200 p-4 shadow-2xs space-y-1">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-extrabold text-slate-800">
                    Lead Created in CRM
                  </span>
                  <span className="text-xs text-slate-400 font-medium">
                    {formattedDate} at {formattedTime}
                  </span>
                </div>
                <p className="text-xs text-slate-500 font-medium">
                  Author registered via{" "}
                  <span className="font-bold text-slate-700 capitalize">{item.data.source.replace(/_/g, " ")}</span>
                  {item.data.bookTopic ? ` with book project: "${item.data.bookTopic}"` : ""}.
                </p>
              </div>
            </div>
          );
        }

        return null;
      })}
    </div>
  );
}
