"use client";

import React, { useEffect, useState } from "react";
import { Clock } from "lucide-react";
import { formatTimeLeft, getFollowUpWindow } from "@/lib/followUp/window";

/** A small colour-coded badge: can a follow-up still be sent to this chat, or has the 24h window closed? */
export default function FollowUpWindowBadge({
  platform,
  messages,
  className = "",
}: {
  platform?: string;
  messages?: Array<{ role?: string; timestamp?: string | null }>;
  className?: string;
}) {
  // The clock only starts after mount so server- and browser-rendered times never disagree.
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    const first = setTimeout(() => setNow(Date.now()), 0);
    const timer = setInterval(() => setNow(Date.now()), 60_000);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, []);

  if (now === null) return null;
  const window = getFollowUpWindow(platform, messages, now);
  if (window.state === "not_applicable" || window.state === "answered" || window.msLeft === null) return null;

  const base = "inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-extrabold border whitespace-nowrap";
  if (window.state === "expired") {
    return (
      <span
        className={`${base} bg-slate-100 text-slate-500 border-slate-200 ${className}`}
        title="More than 24 hours since the author's last message: Meta no longer allows a message."
      >
        <Clock size={11} /> Window closed
      </span>
    );
  }
  if (window.state === "closing_soon") {
    return (
      <span
        className={`${base} bg-amber-50 text-amber-800 border-amber-200 ${className}`}
        title="Send a follow-up soon: the 24-hour messaging window is about to close."
      >
        <Clock size={11} /> Send now · {formatTimeLeft(window.msLeft)} left
      </span>
    );
  }
  return (
    <span
      className={`${base} bg-emerald-50 text-emerald-700 border-emerald-200 ${className}`}
      title="Our message is the last one and the 24-hour messaging window is still open."
    >
      <Clock size={11} /> Can follow up · {formatTimeLeft(window.msLeft)} left
    </span>
  );
}
