"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard,
  Bot,
  Users,
  UserPlus,
  Settings,
  MessageSquare,
  Layers,
  MessageCircle,
  Sparkles,
  PhoneCall,
  MessageSquareReply,
  Network,
  BarChart3,
  ShieldCheck,
  X,
  Mail,
  UserCheck,
  KeyRound,
  Bell,
  Radio,
  PhoneForwarded,
  Timer,
} from "lucide-react";
import { DEFAULT_BRAND, getBrand } from "@/lib/brands";
import { isNavLinkVisible, isRouteAllowedForBrand } from "@/lib/brands/dashboard";
import WorkspaceSwitcher, { type WorkspaceInfo } from "@/components/sidebar/WorkspaceSwitcher";

const DEFAULT_WORKSPACE: WorkspaceInfo = { active: DEFAULT_BRAND, allowed: [DEFAULT_BRAND] };

/** Pending Sign Up Leads count for the sidebar badge */
function useSignUpLeadsBadge(pathname: string | null) {
  const [pendingCount, setPendingCount] = useState(0);

  useEffect(() => {
    let cancelled = false;

    const load = () => {
      if (document.visibilityState === "hidden") return;
      fetch("/api/signup-leads/count", { cache: "no-store" })
        .then((res) => (res.ok ? res.json() : null))
        .then((data) => {
          if (!cancelled && data && typeof data.pendingCount === "number") {
            setPendingCount(data.pendingCount);
          }
        })
        .catch(() => {});
    };

    load();
    const timer = setInterval(load, 60_000);
    document.addEventListener("visibilitychange", load);
    return () => {
      cancelled = true;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", load);
    };
  }, [pathname]);

  return pendingCount;
}

/** Unread incoming emails or pending drafts count for the Emails tab */
function useEmailBadge(pathname: string | null) {
  const [badge, setBadge] = useState({ unreadInboxCount: 0, draftsCount: 0 });

  useEffect(() => {
    let cancelled = false;

    const load = () => {
      if (document.visibilityState === "hidden") return;
      fetch("/api/emails/count", { cache: "no-store" })
        .then((res) => (res.ok ? res.json() : null))
        .then((data) => {
          if (!cancelled && data && typeof data.unreadInboxCount === "number") {
            setBadge({
              unreadInboxCount: data.unreadInboxCount,
              draftsCount: data.draftsCount || 0,
            });
          }
        })
        .catch(() => {});
    };

    load();
    const timer = setInterval(load, 60_000);
    document.addEventListener("visibilitychange", load);
    return () => {
      cancelled = true;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", load);
    };
  }, [pathname]);

  return badge;
}

/** Drafts waiting for approval; refreshed every minute, on navigation, and right after a send/dismiss. */
function useFollowUpBadge(pathname: string | null) {
  const [badge, setBadge] = useState({ count: 0, flagged: 0 });

  useEffect(() => {
    let cancelled = false;

    const load = () => {
      if (document.visibilityState === "hidden") return;
      fetch("/api/follow-ups/count", { cache: "no-store" })
        .then((res) => (res.ok ? res.json() : null)) // keep the last value on errors or an expired session
        .then((data) => {
          if (!cancelled && data && typeof data.count === "number") {
            setBadge({ count: data.count, flagged: data.flagged || 0 });
          }
        })
        .catch(() => {
          // network hiccup: keep the last known value
        });
    };

    load();
    const timer = setInterval(load, 60_000);
    window.addEventListener("followups:changed", load);
    document.addEventListener("visibilitychange", load);
    return () => {
      cancelled = true;
      clearInterval(timer);
      window.removeEventListener("followups:changed", load);
      document.removeEventListener("visibilitychange", load);
    };
  }, [pathname]);

  return badge;
}

export default function Sidebar({
  mobileOpen = false,
  onClose,
  workspace = DEFAULT_WORKSPACE,
}: {
  mobileOpen?: boolean;
  onClose?: () => void;
  workspace?: WorkspaceInfo;
}) {
  const pathname = usePathname();
  const followUpBadge = useFollowUpBadge(pathname);
  const emailBadge = useEmailBadge(pathname);
  const signUpLeadsPending = useSignUpLeadsBadge(pathname);

  const allLinks = [
    { href: "/", label: "Dashboard", icon: LayoutDashboard },
    { href: "/leads", label: "Leads", icon: Users, exact: true },
    { href: "/signup-leads", label: "Sign Up Leads", icon: UserCheck },
    { href: "/conversations", label: "Voice Calls", icon: MessageSquare },
    { href: "/chats", label: "Chats", icon: MessageCircle },
    { href: "/emails", label: "Emails", icon: Mail },
    { href: "/follow-ups", label: "Follow-ups", icon: MessageSquareReply },
    { href: "/sales-queue", label: "Sales Queue", icon: PhoneForwarded, isNew: true },
    { href: "/notifications", label: "Notifications", icon: Bell },
    { href: "/lead-chats", label: "Live Chats", icon: MessageCircle },
    { href: "/new-live-chat", label: "New Live Chat", icon: Bot, isNew: true },
    { href: "/chat-follow-ups", label: "Chat Follow-ups", icon: Timer, isNew: true },
    { href: "/live-visitors", label: "Live Visitors", icon: Radio, isNew: true },
    { href: "/live-stats", label: "Live Stats", icon: BarChart3, isNew: true },
    { href: "/batches", label: "Batches", icon: Layers },
    { href: "/inngest", label: "Inngest Health", icon: Network },
  ];
  const links = allLinks.filter((link) => isNavLinkVisible(link.href, workspace.active));
  const showAgentSettings = isRouteAllowedForBrand("/agent/settings", workspace.active);
  // Brands with their own logo show it; brands without one keep the 3Knots logo.
  const workspaceCompany = getBrand(workspace.active).company;
  const workspaceLogo =
    "logoUrl" in workspaceCompany && workspaceCompany.logoUrl
      ? { src: workspaceCompany.logoUrl, alt: workspaceCompany.legalName }
      : null;

  return (
    <>
      {/* Mobile Backdrop Overlay */}
      {mobileOpen && (
        <div
          onClick={onClose}
          className="fixed inset-0 bg-slate-950/70 backdrop-blur-xs z-40 md:hidden transition-opacity"
        />
      )}

      <aside className={`w-[260px] bg-[color:var(--dash-sidebar,#090D14)] text-white flex flex-col fixed inset-y-0 left-0 z-50 transition-transform duration-300 ease-in-out border-r border-slate-800/80 ${mobileOpen ? "translate-x-0 shadow-2xl" : "-translate-x-full md:translate-x-0"
        }`}>
        <div className="px-5 pt-6 pb-5 flex items-center justify-between">
          <Link href="/" onClick={onClose} className="flex items-center decoration-transparent group">
            {workspaceLogo ? (
              <span className="inline-flex items-center rounded-lg bg-white px-2.5 py-1.5 transition-transform group-hover:scale-105">
                <img src={workspaceLogo.src} alt={workspaceLogo.alt} className="h-8 w-auto max-w-[170px] object-contain" />
              </span>
            ) : (
              <img
                src="/logo-light.png"
                alt="3Knots Digital"
                className="h-9 w-auto max-w-[190px] object-contain filter drop-shadow-[0_2px_10px_rgba(var(--dash-glow,245,158,11),0.3)] transition-transform group-hover:scale-105"
              />
            )}
          </Link>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 md:hidden transition-colors"
            title="Close menu"
          >
            <X size={20} />
          </button>
        </div>

        <WorkspaceSwitcher workspace={workspace} />

        <ul className="flex-1 px-3 py-3 sm:py-4 flex flex-col gap-[0.35rem] list-none m-0 overflow-y-auto">
          {links.map((link) => {
            const isActive = link.exact
              ? pathname === link.href
              : (pathname?.startsWith(link.href) ||
                  (link.href === "/inngest" && pathname?.startsWith("/ingest"))) &&
                (link.href !== "/" || pathname === "/");

            const Icon = link.icon;

            return (
              <li key={link.href}>
                <Link
                  href={link.href}
                  onClick={onClose}
                  className={`flex items-center gap-[0.85rem] px-4 py-[0.8rem] rounded-xl font-semibold text-[0.925rem] transition-all duration-200 ${isActive
                      ? "bg-gradient-to-r from-amber-500 via-amber-600 to-orange-600 text-white shadow-[0_4px_16px_rgba(var(--dash-glow,245,158,11),0.35)]"
                      : "text-slate-400 hover:bg-slate-850 hover:text-amber-400"
                    }`}
                >
                  <Icon size={19} className={isActive ? "text-white" : "text-slate-400 group-hover:text-amber-400"} />
                  <span>{link.label}</span>
                  {link.isNew && (
                    <span className={`ml-auto px-1.5 py-0.5 rounded text-[0.65rem] font-black uppercase tracking-wider ${
                      isActive
                        ? "bg-white/20 text-white border border-white/40"
                        : "bg-emerald-500/20 text-emerald-400 border border-emerald-500/40"
                    }`}>
                      NEW
                    </span>
                  )}
                  {link.href === "/signup-leads" && signUpLeadsPending > 0 && (
                    <span
                      title={`${signUpLeadsPending} sign-up lead(s) pending call`}
                      className="ml-auto min-w-[1.4rem] px-1.5 py-0.5 rounded-full text-center text-[0.7rem] font-extrabold leading-none bg-amber-400 text-slate-900"
                    >
                      {signUpLeadsPending > 99 ? "99+" : signUpLeadsPending}
                    </span>
                  )}
                  {link.href === "/emails" &&
                    (emailBadge.unreadInboxCount > 0 || emailBadge.draftsCount > 0) && (
                      <span
                        title={
                          emailBadge.unreadInboxCount > 0
                            ? `${emailBadge.unreadInboxCount} new unread email(s)`
                            : `${emailBadge.draftsCount} draft(s) pending approval`
                        }
                        className={`ml-auto min-w-[1.4rem] px-1.5 py-0.5 rounded-full text-center text-[0.7rem] font-extrabold leading-none ${
                          emailBadge.unreadInboxCount > 0
                            ? "bg-amber-400 text-slate-900"
                            : "bg-slate-700 text-amber-300"
                        }`}
                      >
                        {emailBadge.unreadInboxCount > 0
                          ? emailBadge.unreadInboxCount > 99
                            ? "99+"
                            : emailBadge.unreadInboxCount
                          : emailBadge.draftsCount}
                      </span>
                    )}
                  {link.href === "/follow-ups" && followUpBadge.count > 0 && (
                    <span
                      title={
                        followUpBadge.flagged > 0
                          ? `${followUpBadge.count} follow-up draft(s) waiting, ${followUpBadge.flagged} need a careful look`
                          : `${followUpBadge.count} follow-up draft(s) waiting for approval`
                      }
                      className={`ml-auto min-w-[1.4rem] px-1.5 py-0.5 rounded-full text-center text-[0.7rem] font-extrabold leading-none ${followUpBadge.flagged > 0 ? "bg-red-500 text-white" : "bg-amber-400 text-slate-900"
                        }`}
                    >
                      {followUpBadge.count > 99 ? "99+" : followUpBadge.count}
                    </span>
                  )}
                </Link>
              </li>
            );
          })}

          <li className="mt-auto flex flex-col gap-1">
            <Link
              href="/change-password"
              onClick={onClose}
              className={`flex items-center gap-[0.85rem] px-4 py-[0.75rem] rounded-xl font-semibold text-[0.925rem] transition-all duration-200 ${pathname?.startsWith("/change-password")
                  ? "bg-gradient-to-r from-amber-500 via-amber-600 to-orange-600 text-white shadow-[0_4px_16px_rgba(var(--dash-glow,245,158,11),0.35)]"
                  : "text-slate-400 hover:bg-slate-800 hover:text-amber-400"
                }`}
            >
              <KeyRound size={19} />
              <span>Change Password</span>
            </Link>
            {showAgentSettings && (
            <Link
              href="/agent/settings"
              onClick={onClose}
              className={`flex items-center gap-[0.85rem] px-4 py-[0.75rem] rounded-xl font-semibold text-[0.925rem] transition-all duration-200 ${pathname?.startsWith("/agent/settings")
                  ? "bg-gradient-to-r from-amber-500 via-amber-600 to-orange-600 text-white shadow-[0_4px_16px_rgba(var(--dash-glow,245,158,11),0.35)]"
                  : "text-slate-400 hover:bg-slate-800 hover:text-amber-400"
                }`}
            >
              <Settings size={19} />
              <span>Agent Settings</span>
            </Link>
            )}
          </li>
        </ul>

        {/* Footer Branding Status */}
        <div className="p-4 border-t border-slate-800/80 bg-slate-950/40 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-amber-400 animate-pulse"></span>
            <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">{getBrand(workspace.active).company.badge} Dashboard</span>
          </div>
          <span className="text-[10px] text-amber-400/80 font-mono">v2.4</span>
        </div>
      </aside>
    </>
  );
}
