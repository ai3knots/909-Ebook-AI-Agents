"use client";

import { usePathname, useRouter } from "next/navigation";
import Link from "next/link";
import { LogOut, Menu, KeyRound } from "lucide-react";
import toast from "react-hot-toast";
import AgentSwitcher from "./AgentSwitcher";
import NotificationBell from "./NotificationBell";
import PushNotificationToggle from "./PushNotificationToggle";

export default function Topbar({
  agents = [],
  currentAgentId = "",
  currentAgentName = "",
  onToggleMobileMenu,
  showAgentSwitcher = true,
  defaultTitle = "3knots Digital AI",
}: {
  agents?: any[];
  currentAgentId?: string;
  currentAgentName?: string;
  onToggleMobileMenu?: () => void;
  /** Hidden in workspaces whose brand has no AI voice agent. */
  showAgentSwitcher?: boolean;
  /** Page title for pages without a specific one (the workspace brand name). */
  defaultTitle?: string;
}) {
  const pathname = usePathname();
  const router = useRouter();

  let pageTitle = defaultTitle;
  if (pathname === "/leads") pageTitle = "All Leads";
  if (pathname === "/signup-leads") pageTitle = "Sign Up Leads";
  if (pathname === "/leads/create") pageTitle = "Create Lead";
  if (pathname === "/conversations") pageTitle = "Conversations";
  if (pathname === "/chats") pageTitle = "Chats CRM";
  if (pathname === "/emails") pageTitle = "Email Center";
  if (pathname === "/chat-agent") pageTitle = "SMM Chat";
  if (pathname === "/new-live-chat") pageTitle = "New Live Chat";
  if (pathname === "/chat-to-call") pageTitle = "Chat-to-Call";
  if (pathname === "/system-map") pageTitle = "System Map";
  if (pathname?.startsWith("/batches")) pageTitle = "Outbound Batches";
  if (pathname === "/agent/settings") pageTitle = "Agent Settings";
  if (pathname === "/change-password") pageTitle = "Change Password";

  const handleLogout = async () => {
    try {
      await fetch("/api/auth/logout", { method: "POST" });
      toast.success("Logged out successfully");
      router.push("/login");
      router.refresh();
    } catch {
      router.push("/login");
    }
  };

  return (
    <header className="h-[58px] sm:h-[70px] bg-white border-b border-slate-200 flex items-center justify-between px-3 sm:px-6 lg:px-8 sticky top-0 z-30">
      <div className="flex items-center gap-1.5 sm:gap-3 min-w-0">
        <button
          onClick={onToggleMobileMenu}
          className="p-1.5 -ml-1 rounded-xl text-slate-700 hover:bg-slate-100 hover:text-slate-900 md:hidden transition-colors flex-shrink-0"
          title="Open menu"
        >
          <Menu size={22} />
        </button>
        <h2 className="text-sm sm:text-base md:text-[1.25rem] font-bold text-slate-900 truncate max-w-[110px] xs:max-w-[170px] sm:max-w-none">
          {pageTitle}
        </h2>
      </div>

      <div className="flex items-center gap-1.5 sm:gap-3 flex-shrink-0">
        {showAgentSwitcher && (
          <AgentSwitcher agents={agents} currentAgentId={currentAgentId} initialAgentName={currentAgentName} />
        )}

        <PushNotificationToggle />
        <NotificationBell />

        <div className="inline-flex items-center gap-1.5 px-2 sm:px-3.5 py-1 sm:py-1.5 bg-emerald-50 text-emerald-600 border border-emerald-500/20 rounded-full text-[11px] sm:text-sm font-bold shadow-xs">
          <span className="w-2 h-2 bg-emerald-500 rounded-full animate-pulse shadow-[0_0_0_0_rgba(16,185,129,0.7)]"></span>
          <span className="hidden sm:inline">Agent Online</span>
          <span className="sm:hidden text-[10px]">Live</span>
        </div>

        <Link
          href="/change-password"
          title="Change Admin Password"
          className="flex items-center gap-1.5 p-1.5 sm:px-3 sm:py-1.5 text-xs font-semibold text-slate-600 hover:text-amber-600 bg-slate-100 hover:bg-amber-50 border border-slate-200 hover:border-amber-200 rounded-xl transition-all"
        >
          <KeyRound className="w-3.5 h-3.5" />
          <span className="hidden lg:inline">Password</span>
        </Link>

        <button
          onClick={handleLogout}
          title="Sign Out"
          className="flex items-center gap-1.5 p-1.5 sm:px-3 sm:py-1.5 text-xs font-semibold text-slate-600 hover:text-rose-600 bg-slate-100 hover:bg-rose-50 border border-slate-200 hover:border-rose-200 rounded-xl transition-all cursor-pointer"
        >
          <LogOut className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Logout</span>
        </button>
      </div>
    </header>
  );
}
