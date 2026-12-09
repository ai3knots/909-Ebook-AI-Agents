import { MessageCircle } from "lucide-react";
import connectDB from "@/lib/mongodb";
import ChatLog from "@/models/ChatLog";
import "@/models/Lead";
import ChatsTableClient from "./ChatsTableClient";
import { sanitizeChatLogs } from "@/lib/serialize";
import { generateChatSummaryAction, getEmmaChannelStatus } from "@/actions/chat.actions";
import EmmaGlobalSwitch from "@/components/EmmaGlobalSwitch";

export const dynamic = "force-dynamic";

export default async function ChatsPage() {
  await connectDB();
  
  // Convert mongoose documents to 100% plain serializable objects for Client Component
  const rawChats = await ChatLog.find().populate("leadId").sort({ updatedAt: -1 }).lean();
  const chats = sanitizeChatLogs(rawChats);
  const emmaStatus = await getEmmaChannelStatus();

  // Background auto-heal for chats with missing or placeholder summaries
  const unsummarized = rawChats.filter((c: any) => 
    (!c.rawWebhookPayload?.analysis?.summary || c.chatSummary?.startsWith("Author exploring") || c.chatSummary?.startsWith("Initial author")) &&
    Array.isArray(c.messages) && c.messages.length > 0
  );

  if (unsummarized.length > 0) {
    unsummarized.slice(0, 3).forEach((c: any) => {
      generateChatSummaryAction(c._id.toString()).catch(() => {});
    });
  }


  return (
    <div className="font-sans space-y-6">
      <div className="w-full space-y-6">
        
        {/* Page Header */}
        <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-5 pb-5 border-b border-slate-200">
          <div>
            <div className="flex items-center gap-2.5 mb-1.5">
              <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-gradient-to-br from-amber-500 via-amber-600 to-orange-600 flex items-center justify-center shadow-md shadow-amber-500/25 shrink-0">
                <MessageCircle className="text-white w-4 h-4 sm:w-5 sm:h-5" />
              </div>
              <h1 className="text-xl sm:text-2xl lg:text-3xl font-extrabold text-slate-900 tracking-tight">
                Conversations
                <span className="hidden sm:inline text-slate-400 font-normal text-base sm:text-lg ml-2 font-mono">
                  (Messenger, IG & Live Chat)
                </span>
              </h1>
            </div>
            <p className="text-slate-500 text-xs sm:text-sm font-medium max-w-2xl leading-relaxed">
              Unified conversational leads from Meta Messenger, Instagram Direct, and Website Live Chat.
            </p>
          </div>
          <div className="w-full lg:w-auto shrink-0">
            <EmmaGlobalSwitch
              initialMessengerEnabled={emmaStatus.messengerEnabled}
              initialInstagramEnabled={emmaStatus.instagramEnabled}
              initialLiveChatEnabled={emmaStatus.liveChatEnabled}
              initialEnabled={emmaStatus.globalEnabled}
            />
          </div>
        </div>

        {/* Chats Table & Mobile Feed */}
        <ChatsTableClient chats={chats} />
      </div>
    </div>
  );
}
