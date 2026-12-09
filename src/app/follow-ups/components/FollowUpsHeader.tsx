"use client";

import React from "react";
import {
  MessageSquareReply,
  RefreshCw,
  Settings2,
  ShieldCheck,
  Zap,
} from "lucide-react";

interface FollowUpsHeaderProps {
  emailApprovalRequired: boolean;
  togglingEmailApproval: boolean;
  onToggleEmailApproval: () => void;
  isRefreshing: boolean;
  onRefresh: () => void;
  showSettings: boolean;
  onToggleSettings: () => void;
}

export default function FollowUpsHeader({
  emailApprovalRequired,
  togglingEmailApproval,
  onToggleEmailApproval,
  isRefreshing,
  onRefresh,
  showSettings,
  onToggleSettings,
}: FollowUpsHeaderProps) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white rounded-2xl border border-slate-200/80 p-5 shadow-2xs">
      <div className="flex items-center gap-3.5">
        <div className="w-11 h-11 rounded-xl bg-gradient-to-br from-amber-500 via-amber-600 to-orange-600 flex items-center justify-center shadow-md shadow-amber-500/20 text-white shrink-0">
          <MessageSquareReply className="w-5 h-5" />
        </div>
        <div>
          <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight flex items-center gap-2">
            Follow-up Center
            <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-amber-800">
              AI Automation
            </span>
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 font-medium mt-0.5">
            Review AI chat follow-ups (7–8h quiet window) and execute scheduled phone callbacks.
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 self-start sm:self-center">
        <button
          type="button"
          onClick={onToggleEmailApproval}
          disabled={togglingEmailApproval}
          className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-extrabold border transition-colors shadow-2xs cursor-pointer ${
            emailApprovalRequired
              ? "bg-indigo-50 text-indigo-800 border-indigo-200 hover:bg-indigo-100"
              : "bg-emerald-100 text-emerald-900 border-emerald-300 hover:bg-emerald-200"
          }`}
          title="Toggle whether AI context emails wait for human approval or are auto-sent directly by Alex"
        >
          {emailApprovalRequired ? (
            <ShieldCheck className="w-3.5 h-3.5" />
          ) : (
            <Zap className="w-3.5 h-3.5" />
          )}
          <span>
            {emailApprovalRequired
              ? "Email Human Approval: ON"
              : "Email Human Approval: OFF (Alex Auto-Send)"}
          </span>
        </button>

        <button
          type="button"
          onClick={onRefresh}
          disabled={isRefreshing}
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-700 bg-white hover:bg-slate-50 transition-colors shadow-2xs cursor-pointer"
          title="Refresh lists"
        >
          <RefreshCw
            className={`w-3.5 h-3.5 ${isRefreshing ? "animate-spin text-amber-600" : "text-slate-500"}`}
          />
          Refresh
        </button>

        <button
          type="button"
          onClick={onToggleSettings}
          className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold transition-all shadow-2xs cursor-pointer ${
            showSettings
              ? "bg-slate-900 text-white"
              : "border border-slate-200 text-slate-700 bg-white hover:bg-slate-50"
          }`}
        >
          <Settings2 className="w-3.5 h-3.5" />
          {showSettings ? "Close Settings" : "⚙️ Settings"}
        </button>
      </div>
    </div>
  );
}
