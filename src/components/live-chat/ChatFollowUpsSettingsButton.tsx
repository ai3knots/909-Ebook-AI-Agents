'use client';

import React, { useState } from 'react';
import { Settings } from 'lucide-react';
import Modal from '@/components/ui/Modal';
import StaticMessagesAndDelaySettingsCard from './StaticMessagesAndDelaySettingsCard';

interface ChatFollowUpsSettingsButtonProps {
  advisorName?: string;
}

/** "Settings" button for the chat hub and Live Stats: opens the opening message and follow-ups editor. */
export default function ChatFollowUpsSettingsButton({ advisorName }: ChatFollowUpsSettingsButtonProps) {
  const [isOpen, setIsOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setIsOpen(true)}
        className="p-2.5 rounded-xl bg-white hover:bg-slate-50 border border-slate-200 hover:border-amber-400 text-slate-700 hover:text-amber-600 shadow-xs transition-all flex items-center gap-1.5 text-xs font-bold cursor-pointer"
        title="Chat opening message and follow-ups"
      >
        <Settings className="w-4 h-4" />
        <span className="hidden sm:inline">Settings</span>
      </button>
      <Modal
        isOpen={isOpen}
        onClose={() => setIsOpen(false)}
        title="Chat Settings"
        subtitle="Opening message and follow-ups while a visitor is quiet"
        icon={<Settings className="w-5 h-5" />}
        size="2xl"
        bodyClassName="p-4 sm:p-6 overflow-y-auto bg-slate-50"
      >
        <StaticMessagesAndDelaySettingsCard mode="standalone" theme="light" advisorName={advisorName} />
      </Modal>
    </>
  );
}
