"use client";

import { useState, useRef, useEffect } from "react";
import { MessageCircle, Globe, Sparkles, ChevronDown, Check, ShieldAlert, SlidersHorizontal, X } from "lucide-react";
import toast from "react-hot-toast";
import { setEmmaGlobalEnabled, setEmmaChannelEnabledAction } from "@/actions/chat.actions";
import ConfirmModal from "@/components/ConfirmModal";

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

interface EmmaGlobalSwitchProps {
  initialEnabled?: boolean;
  initialMessengerEnabled?: boolean;
  initialLiveChatEnabled?: boolean;
  initialInstagramEnabled?: boolean;
}

interface PendingConfirmState {
  isOpen: boolean;
  channel?: "messenger" | "web" | "instagram" | "all";
  targetState: boolean;
  title: string;
  message: string;
  confirmText: string;
  variant: "danger" | "primary" | "warning";
}

export default function EmmaGlobalSwitch({
  initialEnabled = true,
  initialMessengerEnabled,
  initialLiveChatEnabled,
  initialInstagramEnabled,
}: EmmaGlobalSwitchProps) {
  const [messengerEnabled, setMessengerEnabled] = useState(
    initialMessengerEnabled !== undefined ? initialMessengerEnabled : initialEnabled
  );
  const [liveChatEnabled, setLiveChatEnabled] = useState(
    initialLiveChatEnabled !== undefined ? initialLiveChatEnabled : initialEnabled
  );
  const [instagramEnabled, setInstagramEnabled] = useState(
    initialInstagramEnabled !== undefined ? initialInstagramEnabled : initialEnabled
  );
  const [busy, setBusy] = useState(false);
  const [mobileDropdownOpen, setMobileDropdownOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement | null>(null);

  const [confirmModal, setConfirmModal] = useState<PendingConfirmState>({
    isOpen: false,
    targetState: false,
    title: "",
    message: "",
    confirmText: "",
    variant: "danger",
  });

  const anyActive = messengerEnabled || liveChatEnabled || instagramEnabled;
  const activeCount = [messengerEnabled, liveChatEnabled, instagramEnabled].filter(Boolean).length;

  // Close dropdown on outside click
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setMobileDropdownOpen(false);
      }
    }
    if (mobileDropdownOpen) {
      document.addEventListener("mousedown", handleClickOutside);
    }
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [mobileDropdownOpen]);

  // Request Confirmation before toggling channel
  const promptToggleChannel = (channel: "messenger" | "web" | "instagram") => {
    const isCurrentlyActive =
      channel === "messenger"
        ? messengerEnabled
        : channel === "instagram"
          ? instagramEnabled
          : liveChatEnabled;

    const channelTitle =
      channel === "messenger"
        ? "Meta Messenger"
        : channel === "instagram"
          ? "Instagram Direct"
          : "Web Live Chat";

    const willBeActive = !isCurrentlyActive;

    if (!willBeActive) {
      // User is PAUSING AI Advisor on this channel
      setConfirmModal({
        isOpen: true,
        channel,
        targetState: false,
        title: `Pause AI Advisor on ${channelTitle}?`,
        message: `The AI advisor will immediately stop replying autonomously to new ${channelTitle} conversations. CRM agents will need to take over and reply manually from the inbox.`,
        confirmText: `Yes, Pause ${channelTitle}`,
        variant: "danger",
      });
    } else {
      // User is RESUMING AI Advisor on this channel
      setConfirmModal({
        isOpen: true,
        channel,
        targetState: true,
        title: `Turn On AI Advisor for ${channelTitle}?`,
        message: `The AI advisor will resume answering new customer inquiries autonomously on ${channelTitle} with real-time AI guidance.`,
        confirmText: `Activate AI Advisor`,
        variant: "primary",
      });
    }
  };

  // Request Confirmation before toggling ALL channels
  const promptToggleAll = () => {
    const willBeActive = !anyActive;
    if (!willBeActive) {
      setConfirmModal({
        isOpen: true,
        channel: "all",
        targetState: false,
        title: "Pause AI Advisor on ALL Channels?",
        message: "This will pause automated AI replies globally across Meta Messenger, Instagram Direct, and Web Live Chat. All conversations will switch to manual CRM takeover.",
        confirmText: "Pause All Channels",
        variant: "danger",
      });
    } else {
      setConfirmModal({
        isOpen: true,
        channel: "all",
        targetState: true,
        title: "Resume AI Advisor on ALL Channels?",
        message: "The AI advisor will be activated globally to reply autonomously to authors across Messenger, Instagram, and Live Chat.",
        confirmText: "Resume All Channels",
        variant: "primary",
      });
    }
  };

  // Execute Confirmed Channel Toggle
  const executeConfirmedAction = async () => {
    if (busy) return;
    const { channel, targetState } = confirmModal;
    setConfirmModal((prev) => ({ ...prev, isOpen: false }));
    setMobileDropdownOpen(false);

    if (channel === "all") {
      setMessengerEnabled(targetState);
      setLiveChatEnabled(targetState);
      setInstagramEnabled(targetState);
      setBusy(true);
      try {
        const res = await setEmmaGlobalEnabled(targetState);
        if (!res.success) {
          setMessengerEnabled(!targetState);
          setLiveChatEnabled(!targetState);
          setInstagramEnabled(!targetState);
          throw new Error(res.error || "Failed to update AI channel switch");
        }
        toast.success(
          targetState
            ? "AI auto-reply active on all channels."
            : "AI auto-reply paused globally across all channels."
        );
      } catch (e: any) {
        toast.error(e.message || "Failed to update global switch");
      } finally {
        setBusy(false);
      }
      return;
    }

    if (!channel) return;

    const current =
      channel === "messenger"
        ? messengerEnabled
        : channel === "instagram"
          ? instagramEnabled
          : liveChatEnabled;

    if (channel === "messenger") setMessengerEnabled(targetState);
    else if (channel === "instagram") setInstagramEnabled(targetState);
    else setLiveChatEnabled(targetState);

    setBusy(true);
    try {
      const res = await setEmmaChannelEnabledAction(channel, targetState);
      if (!res.success) {
        if (channel === "messenger") setMessengerEnabled(current);
        else if (channel === "instagram") setInstagramEnabled(current);
        else setLiveChatEnabled(current);
        throw new Error(res.error || "Failed to update channel");
      }
      const channelName =
        channel === "messenger"
          ? "Meta Messenger"
          : channel === "instagram"
            ? "Instagram Direct"
            : "Web Live Chat";
      toast.success(
        targetState
          ? `${channelName} AI auto-reply activated!`
          : `${channelName} AI paused. Manual CRM takeover active.`
      );
    } catch (e: any) {
      toast.error(e.message || "Failed to update switch");
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <div
        ref={dropdownRef}
        className="relative flex flex-col gap-2 rounded-2xl border border-slate-200/90 bg-white p-3 shadow-xs w-full lg:w-[380px]"
      >
        {/* Header Bar */}
        <div className="flex items-center justify-between pb-1.5 border-b border-slate-100">
          <div className="flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5 text-amber-500 shrink-0" />
            <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-700">
              AI Channels
            </span>
            <span className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold flex items-center gap-1 ${activeCount > 0
                ? "bg-emerald-100 text-emerald-800"
                : "bg-rose-100 text-rose-800"
              }`}>
              <span className={`w-1.5 h-1.5 rounded-full ${activeCount > 0 ? "bg-emerald-500 animate-pulse" : "bg-rose-500"}`} />
              {activeCount}/3 Active
            </span>
          </div>

          {/* Desktop Global Action Button */}
          <button
            type="button"
            onClick={promptToggleAll}
            disabled={busy}
            className="hidden md:inline-block text-[11px] font-bold text-slate-500 hover:text-slate-800 hover:underline cursor-pointer transition-colors disabled:opacity-50"
          >
            {anyActive ? "Pause all" : "Resume all"}
          </button>

          {/* Mobile Action Dropdown Trigger (Replaces tall cards with compact dropdown) */}
          <button
            type="button"
            onClick={() => setMobileDropdownOpen((prev) => !prev)}
            className="md:hidden flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-[11px] font-bold text-slate-700 shadow-2xs transition-all"
          >
            <SlidersHorizontal size={12} className="text-amber-600" />
            <span>Manage</span>
            <ChevronDown size={13} className={`text-slate-400 transition-transform ${mobileDropdownOpen ? "rotate-180" : ""}`} />
          </button>
        </div>

        {/* Mobile Dropdown Popover Menu */}
        {mobileDropdownOpen && (
          <div className="md:hidden flex flex-col gap-1.5 p-2 bg-slate-50 border border-slate-200 rounded-xl mt-1 shadow-md animate-fadeIn">
            <span className="text-[10px] font-extrabold text-slate-400 uppercase tracking-wider px-2 pt-1">
              Channel Automation Toggles
            </span>

            {/* Messenger Item */}
            <div className="flex items-center justify-between p-2 rounded-lg bg-white border border-slate-200/80">
              <div className="flex items-center gap-2">
                <span className={`w-2 h-2 rounded-full ${messengerEnabled ? "bg-emerald-500 animate-pulse" : "bg-rose-500"}`} />
                <div className="flex items-center gap-1.5">
                  <MessageCircle size={14} className={messengerEnabled ? "text-emerald-600" : "text-rose-600"} />
                  <span className="text-xs font-bold text-slate-800">Messenger</span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => promptToggleChannel("messenger")}
                disabled={busy}
                className={`px-2.5 py-1 rounded-md text-[11px] font-bold border cursor-pointer ${messengerEnabled
                    ? "bg-rose-50 text-rose-700 border-rose-200 hover:bg-rose-100"
                    : "bg-emerald-600 text-white border-emerald-600 hover:bg-emerald-700"
                  }`}
              >
                {messengerEnabled ? "Pause" : "Turn On"}
              </button>
            </div>

            {/* Instagram Item */}
            <div className="flex items-center justify-between p-2 rounded-lg bg-white border border-slate-200/80">
              <div className="flex items-center gap-2">
                <span className={`w-2 h-2 rounded-full ${instagramEnabled ? "bg-emerald-500 animate-pulse" : "bg-rose-500"}`} />
                <div className="flex items-center gap-1.5">
                  <InstagramIcon className="w-3.5 h-3.5 text-pink-600" />
                  <span className="text-xs font-bold text-slate-800">Instagram</span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => promptToggleChannel("instagram")}
                disabled={busy}
                className={`px-2.5 py-1 rounded-md text-[11px] font-bold border cursor-pointer ${instagramEnabled
                    ? "bg-rose-50 text-rose-700 border-rose-200 hover:bg-rose-100"
                    : "bg-emerald-600 text-white border-emerald-600 hover:bg-emerald-700"
                  }`}
              >
                {instagramEnabled ? "Pause" : "Turn On"}
              </button>
            </div>

            {/* Live Chat Item */}
            <div className="flex items-center justify-between p-2 rounded-lg bg-white border border-slate-200/80">
              <div className="flex items-center gap-2">
                <span className={`w-2 h-2 rounded-full ${liveChatEnabled ? "bg-emerald-500 animate-pulse" : "bg-rose-500"}`} />
                <div className="flex items-center gap-1.5">
                  <Globe size={14} className={liveChatEnabled ? "text-emerald-600" : "text-rose-600"} />
                  <span className="text-xs font-bold text-slate-800">Web Chat</span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => promptToggleChannel("web")}
                disabled={busy}
                className={`px-2.5 py-1 rounded-md text-[11px] font-bold border cursor-pointer ${liveChatEnabled
                    ? "bg-rose-50 text-rose-700 border-rose-200 hover:bg-rose-100"
                    : "bg-emerald-600 text-white border-emerald-600 hover:bg-emerald-700"
                  }`}
              >
                {liveChatEnabled ? "Pause" : "Turn On"}
              </button>
            </div>

            {/* Global Pause All / Resume All */}
            <button
              type="button"
              onClick={promptToggleAll}
              disabled={busy}
              className="mt-1 w-full py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 text-[11px] font-extrabold transition-all"
            >
              {anyActive ? "⏸️ Pause All Channels" : "▶️ Resume All Channels"}
            </button>
          </div>
        )}

        {/* Desktop View: Full Channel Cards (hidden on mobile, cleanly displayed on desktop) */}
        <div className="hidden md:flex flex-col gap-2">
          {/* Meta Messenger Channel */}
          <div
            className={`flex items-center justify-between px-3 py-2 rounded-xl border transition-all ${messengerEnabled
                ? "bg-emerald-50/70 border-emerald-200/80"
                : "bg-rose-50/70 border-rose-200/80"
              }`}
          >
            <div className="flex items-center gap-2.5">
              <span
                className={`w-2.5 h-2.5 rounded-full ${messengerEnabled ? "bg-emerald-500 animate-pulse" : "bg-rose-500"
                  }`}
              />
              <div>
                <div className="flex items-center gap-1.5">
                  <MessageCircle
                    className={`w-3.5 h-3.5 ${messengerEnabled ? "text-emerald-700" : "text-rose-700"
                      }`}
                  />
                  <p className="text-xs font-black text-slate-800">Meta Messenger</p>
                </div>
                <p
                  className={`text-[10px] font-semibold mt-0.5 ${messengerEnabled ? "text-emerald-700" : "text-rose-700"
                    }`}
                >
                  {messengerEnabled ? "AI Active (Auto-Reply)" : "AI Paused (Manual CRM)"}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => promptToggleChannel("messenger")}
              disabled={busy}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition-all shadow-xs cursor-pointer disabled:opacity-50 ${messengerEnabled
                  ? "bg-white text-rose-700 border-rose-300 hover:bg-rose-100 hover:border-rose-400"
                  : "bg-emerald-600 text-white border-emerald-600 hover:bg-emerald-700"
                }`}
            >
              {messengerEnabled ? "Take Off" : "Turn On"}
            </button>
          </div>

          {/* Instagram Direct Channel */}
          <div
            className={`flex items-center justify-between px-3 py-2 rounded-xl border transition-all ${instagramEnabled
                ? "bg-emerald-50/70 border-emerald-200/80"
                : "bg-rose-50/70 border-rose-200/80"
              }`}
          >
            <div className="flex items-center gap-2.5">
              <span
                className={`w-2.5 h-2.5 rounded-full ${instagramEnabled ? "bg-emerald-500 animate-pulse" : "bg-rose-500"
                  }`}
              />
              <div>
                <div className="flex items-center gap-1.5">
                  <InstagramIcon
                    className={`w-3.5 h-3.5 ${instagramEnabled ? "text-emerald-700" : "text-rose-700"
                      }`}
                  />
                  <p className="text-xs font-black text-slate-800">Instagram Direct</p>
                </div>
                <p
                  className={`text-[10px] font-semibold mt-0.5 ${instagramEnabled ? "text-emerald-700" : "text-rose-700"
                    }`}
                >
                  {instagramEnabled ? "AI Active (Auto-Reply)" : "AI Paused (Manual CRM)"}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => promptToggleChannel("instagram")}
              disabled={busy}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition-all shadow-xs cursor-pointer disabled:opacity-50 ${instagramEnabled
                  ? "bg-white text-rose-700 border-rose-300 hover:bg-rose-100 hover:border-rose-400"
                  : "bg-emerald-600 text-white border-emerald-600 hover:bg-emerald-700"
                }`}
            >
              {instagramEnabled ? "Take Off" : "Turn On"}
            </button>
          </div>

          {/* Web Live Chat Channel */}
          <div
            className={`flex items-center justify-between px-3 py-2 rounded-xl border transition-all ${liveChatEnabled
                ? "bg-emerald-50/70 border-emerald-200/80"
                : "bg-rose-50/70 border-rose-200/80"
              }`}
          >
            <div className="flex items-center gap-2.5">
              <span
                className={`w-2.5 h-2.5 rounded-full ${liveChatEnabled ? "bg-emerald-500 animate-pulse" : "bg-rose-500"
                  }`}
              />
              <div>
                <div className="flex items-center gap-1.5">
                  <Globe
                    className={`w-3.5 h-3.5 ${liveChatEnabled ? "text-emerald-700" : "text-rose-700"
                      }`}
                  />
                  <p className="text-xs font-black text-slate-800">Web Live Chat</p>
                </div>
                <p
                  className={`text-[10px] font-semibold mt-0.5 ${liveChatEnabled ? "text-emerald-700" : "text-rose-700"
                    }`}
                >
                  {liveChatEnabled ? "AI Active (Auto-Reply)" : "AI Paused (Manual CRM)"}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => promptToggleChannel("web")}
              disabled={busy}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition-all shadow-xs cursor-pointer disabled:opacity-50 ${liveChatEnabled
                  ? "bg-white text-rose-700 border-rose-300 hover:bg-rose-100 hover:border-rose-400"
                  : "bg-emerald-600 text-white border-emerald-600 hover:bg-emerald-700"
                }`}
            >
              {liveChatEnabled ? "Take Off" : "Turn On"}
            </button>
          </div>
        </div>
      </div>

      {/* Confirmation Modal to prevent accidental channel pauses on mobile or desktop */}
      <ConfirmModal
        isOpen={confirmModal.isOpen}
        onClose={() => setConfirmModal((prev) => ({ ...prev, isOpen: false }))}
        onConfirm={executeConfirmedAction}
        title={confirmModal.title}
        message={confirmModal.message}
        confirmText={confirmModal.confirmText}
        cancelText="Cancel"
        variant={confirmModal.variant}
        isLoading={busy}
      />
    </>
  );
}
