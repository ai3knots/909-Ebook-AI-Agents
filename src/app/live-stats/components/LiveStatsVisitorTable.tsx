'use client';

import React from 'react';
import PagedList from '@/components/ui/PagedList';
import ChatsAndVisitorsTab from '../../new-live-chat/components/ChatsAndVisitorsTab';
import type { useLiveChatDashboard } from '../../new-live-chat/hooks/useLiveChatDashboard';

interface LiveStatsVisitorTableProps {
  vm: ReturnType<typeof useLiveChatDashboard>;
}

/** The visitor table, 50 per page. */
export default function LiveStatsVisitorTable({ vm }: LiveStatsVisitorTableProps) {
  const resetKey = [
    vm.dateRangePreset,
    vm.customDateFilter,
    vm.domainFilter,
    vm.countryFilter,
    vm.chatFilter,
    vm.discoverySubFilter,
    vm.searchQuery,
  ].join('|');

  return (
    <PagedList
      items={vm.filteredChats}
      getId={(chat) => chat._id}
      resetKey={resetKey}
      storageKey="mph_live_stats_page_size"
      itemLabel="visitors"
      setSelected={vm.setSelectedChatIds}
    >
      {(pageItems, toggleSelectPage) => (
        <ChatsAndVisitorsTab
          filteredChats={pageItems}
          selectedChatIds={vm.selectedChatIds}
          onToggleSelectAll={toggleSelectPage}
          onToggleSelectOne={(chatId) => vm.toggleSetItem(vm.setSelectedChatIds, chatId)}
          leadById={vm.leadById}
          callsByLeadId={vm.callsByLeadId}
          runtimeConfig={vm.runtimeConfig}
          now={vm.now}
          onOpenDrawer={vm.openUnifiedDrawer}
          onDeleteSingleChat={(chatId) =>
            vm.setDeleteModal({ open: true, mode: 'chats', ids: [chatId], cascade: false })
          }
          onRemoteOpenWidget={vm.handleRemoteOpenWidget}
          openingWidgetSessionId={vm.openingWidgetSessionId}
        />
      )}
    </PagedList>
  );
}
