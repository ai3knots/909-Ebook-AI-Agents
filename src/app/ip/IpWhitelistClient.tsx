"use client";

import React, { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import toast from "react-hot-toast";
import {
  ShieldCheck,
  ShieldAlert,
  Plus,
  Trash2,
  Globe,
  MessageSquare,
  CheckCircle2,
  Wifi,
} from "lucide-react";
import {
  addWhitelistedIpAction,
  removeWhitelistedIpAction,
  toggleIpWhitelistAction,
  type IpWhitelistPageState,
} from "@/actions/ipWhitelist.actions";

export default function IpWhitelistClient({
  initialState,
}: {
  initialState: IpWhitelistPageState;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [ipInput, setIpInput] = useState("");
  const [labelInput, setLabelInput] = useState("");

  const { enabled, allowedIps, currentClientIp, currentIpAllowed } = initialState;

  const handleAddIp = (e: React.FormEvent) => {
    e.preventDefault();
    if (!ipInput.trim()) {
      toast.error("Enter at least one IP address or CIDR.");
      return;
    }

    startTransition(async () => {
      const res = await addWhitelistedIpAction(ipInput, labelInput);
      if (res.success) {
        toast.success("IP added to whitelist");
        setIpInput("");
        setLabelInput("");
        router.refresh();
      } else {
        toast.error(res.error || "Failed to add IP");
      }
    });
  };

  const handleAddCurrentIp = () => {
    if (!currentClientIp) {
      toast.error("No external client IP detected on local request.");
      return;
    }
    startTransition(async () => {
      const res = await addWhitelistedIpAction(currentClientIp, "My Current IP");
      if (res.success) {
        toast.success(`Added ${currentClientIp}`);
        router.refresh();
      } else {
        toast.error(res.error || "Failed to add IP");
      }
    });
  };

  const handleRemove = (ip: string) => {
    startTransition(async () => {
      const res = await removeWhitelistedIpAction(ip);
      if (res.success) {
        toast.success(`Removed ${ip}`);
        router.refresh();
      } else {
        toast.error(res.error || "Failed to remove IP");
      }
    });
  };

  const handleToggle = (nextEnabled: boolean, autoInclude = false) => {
    startTransition(async () => {
      const res = await toggleIpWhitelistAction(nextEnabled, autoInclude);
      if (res.success) {
        toast.success(
          nextEnabled
            ? "IP Whitelisting enabled — only listed IPs can access the CRM portal"
            : "IP Whitelisting disabled — portal open to all IPs"
        );
        router.refresh();
      } else {
        toast.error(res.error || "Failed to toggle IP whitelist");
      }
    });
  };

  return (
    <div className="max-w-4xl mx-auto space-y-6 pb-12">
      {/* Header Card */}
      <div className="bg-white rounded-2xl border border-slate-200/80 p-6 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <div
            className={`w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 shadow-sm ${
              enabled
                ? "bg-emerald-600 text-white"
                : "bg-slate-900 text-amber-400"
            }`}
          >
            {enabled ? <ShieldCheck className="w-6 h-6" /> : <ShieldAlert className="w-6 h-6" />}
          </div>
          <div>
            <div className="flex items-center gap-2.5 flex-wrap">
              <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight">
                IP Access Whitelist
              </h1>
              <span
                className={`text-[11px] font-extrabold px-2.5 py-0.5 rounded-full border ${
                  enabled
                    ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                    : "bg-slate-100 text-slate-600 border-slate-200"
                }`}
              >
                {enabled ? "PROTECTION ACTIVE" : "DISABLED (OPEN)"}
              </span>
            </div>
            <p className="text-xs sm:text-sm text-slate-500 font-medium mt-1">
              Restrict website & CRM portal access (`ai.marketingandpublishinghousellc.com`) strictly to approved IP addresses.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {!enabled && currentClientIp && !currentIpAllowed && (
            <button
              onClick={() => handleToggle(true, true)}
              disabled={isPending}
              className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition-colors disabled:opacity-50 cursor-pointer"
            >
              Add My IP & Enable
            </button>
          )}
          <button
            onClick={() => handleToggle(!enabled, false)}
            disabled={isPending}
            className={`px-4 py-2 rounded-xl text-xs font-extrabold transition-colors disabled:opacity-50 cursor-pointer ${
              enabled
                ? "bg-red-600 hover:bg-red-700 text-white"
                : "bg-slate-900 hover:bg-slate-800 text-white"
            }`}
          >
            {enabled ? "Disable Whitelist" : "Enable Whitelist"}
          </button>
        </div>
      </div>

      {/* Public Chat Widget Guarantee + Current IP Banner */}
      <div className="grid sm:grid-cols-2 gap-4">
        <div className="bg-emerald-50/80 border border-emerald-200 rounded-2xl p-4 flex items-start gap-3">
          <MessageSquare className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
          <div className="text-xs text-emerald-950 space-y-1">
            <p className="font-extrabold">Chat Widget Always Stays Public</p>
            <p className="text-emerald-800 leading-relaxed">
              Visitor embeds (`widget.js`, `/embed/chat`, `/api/new-live-chat`, `/api/chats/upload`) and server webhooks remain 100% public regardless of IP whitelist status.
            </p>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-4 flex items-center justify-between gap-3 shadow-2xs">
          <div className="flex items-start gap-3 min-w-0">
            <Wifi className="w-5 h-5 text-indigo-600 shrink-0 mt-0.5" />
            <div className="min-w-0">
              <p className="text-xs font-extrabold text-slate-900">Your Detected IP</p>
              <p className="text-sm font-mono font-bold text-indigo-700 truncate mt-0.5">
                {currentClientIp || "127.0.0.1 (Localhost)"}
              </p>
              <p className="text-[11px] text-slate-500 mt-0.5">
                {currentClientIp
                  ? currentIpAllowed
                    ? "Already allowed"
                    : "Not yet in whitelist"
                  : "Loopback always permitted"}
              </p>
            </div>
          </div>

          {currentClientIp && !currentIpAllowed && (
            <button
              onClick={handleAddCurrentIp}
              disabled={isPending}
              className="px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shrink-0 cursor-pointer disabled:opacity-50"
            >
              + Allow My IP
            </button>
          )}
        </div>
      </div>

      {/* Add IP / CIDR Form */}
      <form
        onSubmit={handleAddIp}
        className="bg-white rounded-2xl border border-slate-200 p-5 shadow-2xs space-y-4"
      >
        <div>
          <h2 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
            <Globe className="w-4 h-4 text-slate-600" />
            Add Allowed IP or CIDR Range
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Supports single IPv4/IPv6 addresses or CIDR ranges (e.g. `203.0.113.10`, `203.0.113.0/24`), or comma-separated multiple IPs.
          </p>
        </div>

        <div className="grid sm:grid-cols-3 gap-3">
          <div className="sm:col-span-1">
            <label className="text-[11px] font-bold text-slate-700 block mb-1">
              IP Address / CIDR *
            </label>
            <input
              type="text"
              placeholder="e.g. 203.0.113.10 or 10.0.0.0/24"
              value={ipInput}
              onChange={(e) => setIpInput(e.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs font-mono text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          <div className="sm:col-span-1">
            <label className="text-[11px] font-bold text-slate-700 block mb-1">
              Label (optional)
            </label>
            <input
              type="text"
              placeholder="e.g. Office WiFi / Home / VPN"
              value={labelInput}
              onChange={(e) => setLabelInput(e.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          <div className="flex items-end">
            <button
              type="submit"
              disabled={isPending || !ipInput.trim()}
              className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold disabled:opacity-50 transition-colors cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Add IP to Whitelist
            </button>
          </div>
        </div>
      </form>

      {/* Allowed IPs List */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xs overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between">
          <h3 className="text-sm font-extrabold text-slate-900">
            Whitelisted IP Addresses ({allowedIps.length})
          </h3>
          <span className="text-[11px] text-slate-500 font-medium">
            Loopback (`127.0.0.1`, `::1`) is always allowed automatically
          </span>
        </div>

        {allowedIps.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500 space-y-1">
            <p className="font-bold text-slate-700 text-sm">No custom IPs added yet</p>
            <p>Add your office/home IP above before enabling protection.</p>
          </div>
        ) : (
          <ul className="divide-y divide-slate-100">
            {allowedIps.map((entry) => {
              const isMine = currentClientIp && entry.ip === currentClientIp;
              return (
                <li
                  key={entry.ip}
                  className="px-5 py-3.5 flex items-center justify-between gap-4 hover:bg-slate-50/70 transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-mono text-sm font-bold text-slate-900">
                          {entry.ip}
                        </span>
                        {entry.label && (
                          <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 border border-slate-200">
                            {entry.label}
                          </span>
                        )}
                        {isMine && (
                          <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200">
                            YOUR CURRENT IP
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-slate-400 mt-0.5">
                        Added {new Date(entry.addedAt).toLocaleString()}
                      </p>
                    </div>
                  </div>

                  <button
                    onClick={() => handleRemove(entry.ip)}
                    disabled={isPending}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-bold text-red-600 hover:bg-red-50 border border-transparent hover:border-red-200 transition-colors disabled:opacity-50 cursor-pointer"
                    title="Remove IP"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Remove
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}

