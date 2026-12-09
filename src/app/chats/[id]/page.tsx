import React from "react";
import connectDB from "@/lib/mongodb";
import ChatLogModel from "@/models/ChatLog";
import "@/models/Lead";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, CheckCircle } from "lucide-react";
import ChatDetailsClient from "./ChatDetailsClient";
import { sanitizeChatLog } from "@/lib/serialize";
import { isChatOngoing } from "@/lib/chatStatus";
import { getActionableDraftForChat, getManualFollowUpStatus, DraftView, ManualFollowUpStatus } from "@/lib/followUp/drafts";
import { getFollowUpWindow } from "@/lib/followUp/window";
import FollowUpDraftCard from "@/components/FollowUpDraftCard";
import FollowUpGenerateButton from "@/components/FollowUpGenerateButton";
import FollowUpWindowBadge from "@/components/FollowUpWindowBadge";
import { getSeenUpTo } from "@/lib/followUp/receipts";

export const dynamic = "force-dynamic";

export default async function ChatDetailsPage({ params }: { params: Promise<{ id: string }> }) {
  const resolvedParams = await params;
  await connectDB();

  let rawChat: any = await ChatLogModel.findById(resolvedParams.id).populate("leadId").lean();

  if (!rawChat) {
    notFound();
  }

  if (rawChat.platform === "web") {
    rawChat.lastSeenAt = rawChat.visitorLastSeenAt || null;
  } else if (!rawChat.lastSeenAt && rawChat.senderPsid) {
    rawChat.lastSeenAt = await getSeenUpTo(rawChat.senderPsid, rawChat.platform);
  }

  const chat = sanitizeChatLog(rawChat);

  if (!chat) {
    notFound();
  }

  const isCompleted = chat.chatStatus === "completed" || chat.chatStatus === "done";
  const ongoing = isChatOngoing(chat.updatedAt);

  // Optional AI follow-up draft awaiting approval. Must never break the chat page.
  let followUpDraft: DraftView | null = null;
  try {
    followUpDraft = await getActionableDraftForChat(resolvedParams.id);
  } catch (error) {
    console.error("Follow-up draft lookup failed:", error);
  }

  // Chats where our message is the last one can get a follow-up written on request.
  const followUpWindow = getFollowUpWindow(chat.platform, chat.messages);
  let manualStatus: ManualFollowUpStatus | null = null;
  if (!followUpDraft && followUpWindow.state !== "not_applicable" && followUpWindow.state !== "answered") {
    try {
      manualStatus = await getManualFollowUpStatus(resolvedParams.id);
    } catch (error) {
      console.error("Follow-up status lookup failed:", error);
    }
  }

  return (
    <div className="min-h-screen bg-[#f8fafc] p-6 lg:p-10 font-sans">
      <div className="max-w-7xl mx-auto space-y-6">
        
        {/* Navigation Breadcrumb & Meta Bar */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200">
          <div className="flex items-center gap-3">
            <Link
              href="/chats"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-slate-200 text-xs font-bold text-slate-700 hover:bg-slate-50 transition-colors shadow-xs"
            >
              <ArrowLeft className="w-4 h-4 text-slate-500" />
              Back to Conversations
            </Link>

            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold text-slate-400">Session ID:</span>
              <span className="text-xs font-mono font-bold text-slate-800 bg-slate-100 px-2 py-0.5 rounded-md">
                {chat.senderPsid || chat._id}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            {/* Platform Badge */}
            {chat.platform === "instagram" ? (
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-gradient-to-r from-pink-50 to-purple-50 text-pink-700 border border-pink-200">
                <span className="w-1.5 h-1.5 rounded-full bg-pink-500" />
                Instagram Direct
              </span>
            ) : chat.platform === "messenger" ? (
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-blue-50 text-blue-700 border border-blue-200">
                <span className="w-1.5 h-1.5 rounded-full bg-blue-500" />
                Meta Messenger
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-amber-50 text-amber-800 border border-amber-200">
                <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-pulse" />
                Web Live Chat
              </span>
            )}

            <FollowUpWindowBadge platform={chat.platform} messages={chat.messages} />

            {/* Outcome Badge */}
            {chat.chatOutcome && (
              <span className="px-3 py-1 rounded-full text-xs font-bold bg-amber-50 text-amber-800 border border-amber-200/80">
                {chat.chatOutcome}
              </span>
            )}

            {/* Status Badge */}
            <span className={`inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-bold ${
              ongoing
                ? "bg-sky-50 text-sky-800 border border-sky-200/80"
                : isCompleted
                ? "bg-emerald-50 text-emerald-700 border border-emerald-200/80"
                : "bg-amber-50 text-amber-700 border border-amber-200/80"
            }`}>
              <CheckCircle className="w-3.5 h-3.5" />
              {ongoing ? "Ongoing" : (chat.chatStatus || "Completed")}
            </span>
          </div>
        </div>

        {followUpDraft && (
          <FollowUpDraftCard key={`${followUpDraft.chatId}-${followUpDraft.generatedAt}`} draft={followUpDraft} showContext={false} />
        )}

        {manualStatus && (
          <FollowUpGenerateButton
            chatId={chat._id}
            platform={chat.platform}
            messages={chat.messages}
            canGenerate={manualStatus.canGenerate}
            blockedReason={manualStatus.blockedReason}
          />
        )}

        {/* Interactive Chat Details Body */}
        <ChatDetailsClient chat={chat} />

      </div>
    </div>
  );
}
