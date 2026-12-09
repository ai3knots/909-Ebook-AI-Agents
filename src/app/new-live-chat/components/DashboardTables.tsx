'use client';

import React from 'react';
import PagedList from '@/components/ui/PagedList';
import ChatsAndVisitorsTab from './ChatsAndVisitorsTab';
import CallsTab from './CallsTab';
import ScheduledCallsTab from './ScheduledCallsTab';
import LeadsTab from './LeadsTab';
import { getLeadIdStr } from './types';
import type { useLiveChatDashboard } from '../hooks/useLiveChatDashboard';

type DashboardVm = ReturnType<typeof useLiveChatDashboard>;

function ChatsTable({ vm }: { vm: DashboardVm }) {
  const resetKey = [vm.chatFilter, vm.discoverySubFilter, vm.searchQuery, vm.dateRangePreset, vm.customDateFilter, vm.domainFilter, vm.countryFilter].join('|');
  return (
    <PagedList items={vm.filteredChats} getId={(c) => c._id} resetKey={resetKey} storageKey="mph_hub_chats_page_size" itemLabel="chats" setSelected={vm.setSelectedChatIds}>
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
          onRemoteOpenWidget={vm.handleRemoteOpenWidget}
          openingWidgetSessionId={vm.openingWidgetSessionId}
          onDeleteSingleChat={(chatId) => vm.setDeleteModal({ open: true, mode: 'chats', ids: [chatId], cascade: false })}
        />
      )}
    </PagedList>
  );
}

function CallsTable({ vm }: { vm: DashboardVm }) {
  return (
    <PagedList items={vm.filteredCalls} getId={(r) => r.rowKey} resetKey={[vm.callFilter, vm.searchQuery].join('|')} storageKey="mph_hub_calls_page_size" itemLabel="calls" setSelected={vm.setSelectedCallKeys}>
      {(pageItems, toggleSelectPage) => (
        <CallsTab
          filteredCalls={pageItems}
          selectedCallKeys={vm.selectedCallKeys}
          onToggleSelectAll={toggleSelectPage}
          onToggleSelectOne={(rowKey) => vm.toggleSetItem(vm.setSelectedCallKeys, rowKey)}
          isDialing={vm.isDialing}
          onDialNow={vm.handleDialNow}
          onOpenDrawer={vm.openUnifiedDrawer}
          onDeleteSingleCall={(rowKey) => vm.setDeleteModal({ open: true, mode: 'calls', ids: [rowKey], cascade: false })}
        />
      )}
    </PagedList>
  );
}

function ScheduledTable({ vm }: { vm: DashboardVm }) {
  return (
    <PagedList items={vm.filteredScheduled} getId={(r) => r.rowKey} resetKey={[vm.scheduledFilter, vm.searchQuery].join('|')} storageKey="mph_hub_scheduled_page_size" itemLabel="scheduled calls" setSelected={vm.setSelectedScheduledKeys}>
      {(pageItems, toggleSelectPage) => (
        <ScheduledCallsTab
          filteredScheduled={pageItems}
          selectedScheduledKeys={vm.selectedScheduledKeys}
          onToggleSelectAll={toggleSelectPage}
          onToggleSelectOne={(rowKey) => vm.toggleSetItem(vm.setSelectedScheduledKeys, rowKey)}
          now={vm.now}
          currentPktTimeStr={vm.currentPktTimeStr}
          isDialing={vm.isDialing}
          onDialNow={vm.handleDialNow}
          onOpenDrawer={vm.openUnifiedDrawer}
          onCancelSingleSchedule={vm.handleCancelSingleSchedule}
        />
      )}
    </PagedList>
  );
}

function LeadsTable({ vm, callTools }: { vm: DashboardVm; callTools: boolean }) {
  return (
    <PagedList items={vm.filteredLeads} getId={(l) => getLeadIdStr(l)} resetKey={[vm.leadFilter, vm.searchQuery].join('|')} storageKey="mph_hub_leads_page_size" itemLabel="leads" setSelected={vm.setSelectedLeadIds}>
      {(pageItems, toggleSelectPage) => (
        <LeadsTab
          filteredLeads={pageItems}
          selectedLeadIds={vm.selectedLeadIds}
          onToggleSelectAll={toggleSelectPage}
          onToggleSelectOne={(leadId) => vm.toggleSetItem(vm.setSelectedLeadIds, leadId)}
          chatsByLeadId={vm.chatsByLeadId}
          callsByLeadId={vm.callsByLeadId}
          onReviewDial={callTools ? (leadId) => vm.setReviewDialLeadId(leadId) : undefined}
          onOpenDrawer={vm.openUnifiedDrawer}
          onDeleteSingleLead={(leadId) => vm.setDeleteModal({ open: true, mode: 'leads', ids: [leadId], cascade: true })}
        />
      )}
    </PagedList>
  );
}

/** The table for the active tab, 50 rows per page. `callTools` false (no AI calls): chats and leads only, no dial buttons. */
export default function DashboardTables({ vm, callTools = true }: { vm: DashboardVm; callTools?: boolean }) {
  if (vm.activeTab === 'chats') return <ChatsTable vm={vm} />;
  if (vm.activeTab === 'leads') return <LeadsTable vm={vm} callTools={callTools} />;
  if (!callTools) return <ChatsTable vm={vm} />;
  if (vm.activeTab === 'calls') return <CallsTable vm={vm} />;
  if (vm.activeTab === 'scheduled') return <ScheduledTable vm={vm} />;
  return null;
}
