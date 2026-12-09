import React from 'react';
import { MessageCircle, Radio, UserCheck } from 'lucide-react';
import { StatCard } from '@/components/ui';
import { INBOX_WINDOW_DAYS } from '@/lib/leadChatInboxConfig';

export default function InboxStats({
  onlineCount,
  chatCount,
  leadCount,
}: {
  onlineCount: number;
  chatCount: number;
  leadCount: number;
}) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4">
      <StatCard label="Online now" value={onlineCount} icon={<Radio className="w-5 h-5" />} tone="emerald" />
      <StatCard
        label={`Chats (${INBOX_WINDOW_DAYS} days)`}
        value={chatCount}
        icon={<MessageCircle className="w-5 h-5" />}
        tone="amber"
      />
      <StatCard
        label={`Leads captured (${INBOX_WINDOW_DAYS} days)`}
        value={leadCount}
        icon={<UserCheck className="w-5 h-5" />}
        tone="indigo"
      />
    </div>
  );
}
