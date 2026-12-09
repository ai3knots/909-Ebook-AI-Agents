"use client";

import { useState } from "react";
import { Phone, Loader2 } from "lucide-react";
import CallReviewModal from "./CallReviewModal";

export default function TriggerCallButton({ 
  leadId, 
  currentStatus 
}: { 
  leadId: string; 
  currentStatus: string; 
}) {
  const [isModalOpen, setIsModalOpen] = useState(false);

  const isCallActive = ["initiating", "in_progress", "ringing"].includes(currentStatus);

  if (isCallActive) {
    return (
      <button 
        disabled 
        className="w-full py-4 bg-amber-100 text-amber-700 rounded-xl font-bold flex items-center justify-center gap-2 opacity-80 cursor-not-allowed"
      >
        <Loader2 size={18} className="animate-spin" />
        Call In Progress...
      </button>
    );
  }

  return (
    <>
      <button
        onClick={() => setIsModalOpen(true)}
        className="w-full py-4 bg-gradient-to-r from-amber-500 via-amber-600 to-orange-600 hover:opacity-95 text-white rounded-xl font-bold flex items-center justify-center gap-2 transition-all shadow-[0_4px_14px_0_rgba(245,158,11,0.35)] hover:shadow-[0_6px_20px_rgba(245,158,11,0.45)] hover:-translate-y-0.5 active:translate-y-0 cursor-pointer"
      >
        <Phone size={18} />
        Retry Outbound Voice Call
      </button>

      <CallReviewModal
        leadId={leadId}
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
      />
    </>
  );
}
