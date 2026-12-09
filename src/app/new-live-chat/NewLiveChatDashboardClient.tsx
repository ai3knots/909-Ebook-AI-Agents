'use client';

import React from 'react';
import type { BrandKey } from '@/lib/brands';
import toast, { Toaster } from 'react-hot-toast';
import ChatWidget from '@/components/ChatWidget';
import CallReviewModal from '@/app/leads/[id]/CallReviewModal';
import { NewLiveChatRuntimeConfig } from '@/actions/newLiveChatHub.actions';
import type { WidgetControllerConfig } from '@/lib/widgetControllerConfig';

import DashboardHeader from './components/DashboardHeader';
import DashboardFilterBar from './components/DashboardFilterBar';
import DashboardTables from './components/DashboardTables';
import UnifiedSlideOverDrawer from './components/UnifiedSlideOverDrawer';
import DeleteConfirmationModal from './components/DeleteConfirmationModal';
import CallTriggeredModal from './components/CallTriggeredModal';
import LiveActivityCenterToast from './components/LiveActivityCenterToast';
import { useLiveChatDashboard } from './hooks/useLiveChatDashboard';

export default function NewLiveChatDashboardClient({
  initialChats,
  initialLeads,
  initialCalls,
  initialConfig,
  initialWidgetConfig,
  initialServerNow,
  callTools = true,
  brandKey,
}: {
  initialChats: any[];
  initialLeads: any[];
  initialCalls: any[];
  initialConfig: NewLiveChatRuntimeConfig;
  initialWidgetConfig: WidgetControllerConfig;
  initialServerNow?: number;
  /** False for brands without AI calls (Studio): chats and leads only, no call controls. */
  callTools?: boolean;
  /** Workspace brand: only its own site's sessions are listed. */
  brandKey?: BrandKey;
}) {
  const vm = useLiveChatDashboard({
    initialChats,
    initialLeads,
    initialCalls,
    initialConfig,
    initialServerNow,
    persistStorageKey: 'mph_live_chat_hub_filters_v1',
    chattedOnly: true,
    siteBrand: brandKey,
  });

  return (
    <div className="min-h-screen bg-[#f8fafc] text-slate-800 p-4 sm:p-6 lg:p-8 font-sans">
      <Toaster position="top-right" toastOptions={{ duration: 3000 }} />

      <div className="max-w-7xl mx-auto space-y-5">
        <DashboardHeader
          runtimeConfig={vm.runtimeConfig}
          widgetConfig={initialWidgetConfig}
          isRefreshing={vm.isRefreshing}
          onRefresh={vm.handleRefresh}
          activeTab={vm.activeTab}
          setActiveTab={vm.setActiveTab}
          visitorStats={vm.visitorStats}
          callsCount={vm.calls.length}
          scheduledCount={vm.scheduledCallRows.length}
          leadsCount={vm.leads.length}
          callTools={callTools}
        />

        <DashboardFilterBar
          activeTab={vm.activeTab}
          setActiveTab={vm.setActiveTab}
          searchQuery={vm.searchQuery}
          setSearchQuery={vm.setSearchQuery}
          visitorStats={vm.visitorStats}
          unifiedCallRowsCount={vm.unifiedCallRows.length}
          callsCount={vm.calls.length}
          scheduledCallRows={vm.scheduledCallRows}
          leadsCount={vm.leads.length}
          dateFilteredChats={vm.dateFilteredChats}
          chatFilter={vm.chatFilter}
          setChatFilter={vm.setChatFilter}
          callFilter={vm.callFilter}
          setCallFilter={vm.setCallFilter}
          scheduledFilter={vm.scheduledFilter}
          setScheduledFilter={vm.setScheduledFilter}
          leadFilter={vm.leadFilter}
          setLeadFilter={vm.setLeadFilter}
          now={vm.now}
          currentPktTimeStr={vm.currentPktTimeStr}
          activeSelectionCount={vm.activeSelectionCount}
          selectedScheduledCount={vm.selectedScheduledKeys.size}
          onClearSelection={vm.clearActiveSelection}
          onBulkCancelScheduled={vm.handleBulkCancelScheduled}
          onOpenBulkDelete={vm.openBulkDeleteModal}
          callTools={callTools}
        />

        <DashboardTables vm={vm} callTools={callTools} />
      </div>

      <UnifiedSlideOverDrawer
        resolvedDrawer={vm.resolvedDrawer}
        drawerView={vm.drawerView}
        setDrawerView={vm.setDrawerView}
        onClose={() => vm.setDrawerTarget(null)}
        runtimeConfig={vm.runtimeConfig}
        togglingChatId={vm.togglingChatId}
        onToggleAgent={vm.handleToggleAgent}
        replyDraft={vm.replyDraft}
        setReplyDraft={vm.setReplyDraft}
        sendingReplyId={vm.sendingReplyId}
        onSendAdminReply={vm.handleSendAdminReply}
        onReviewDial={(leadId) => vm.setReviewDialLeadId(leadId)}
        isDialing={vm.isDialing}
        onDialNow={vm.handleDialNow}
        isVisitorTyping={vm.isVisitorTypingInDrawer}
        visitorTypingPreview={vm.visitorTypingPreviewInDrawer}
        onRemoteOpenWidget={vm.handleRemoteOpenWidget}
        openingWidgetSessionId={vm.openingWidgetSessionId}
        callTools={callTools}
      />

      <DeleteConfirmationModal
        deleteModal={vm.deleteModal}
        setDeleteModal={vm.setDeleteModal}
        isDeleting={vm.isDeleting}
        onConfirmDelete={vm.handleConfirmDelete}
      />

      <CallTriggeredModal
        alert={vm.callTriggeredAlert}
        onClose={() => vm.setCallTriggeredAlert(null)}
        onOpenDrawer={(sessionId) => {
          const matchingChat = vm.chats.find((c: any) => c.senderPsid === sessionId);
          if (matchingChat) {
            vm.setDrawerTarget({
              chatId: matchingChat._id,
              leadId: matchingChat.leadId ? String(matchingChat.leadId) : undefined,
              initialView: 'chat',
            });
          }
        }}
      />

      <LiveActivityCenterToast
        alert={vm.liveCenterAlert}
        onClose={() => vm.setLiveCenterAlert(null)}
        onOpenChat={(alert) => {
          const matchingChat =
            (alert.chatId ? vm.chats.find((c: any) => c._id === alert.chatId) : null) ||
            vm.chats.find((c: any) => c.senderPsid === alert.sessionId);
          if (matchingChat) {
            vm.openUnifiedDrawer({
              chatId: matchingChat._id,
              leadId: matchingChat.leadId ? String(matchingChat.leadId) : alert.leadId,
              initialView: 'chat',
            });
          } else if (alert.chatId || alert.leadId) {
            vm.openUnifiedDrawer({
              chatId: alert.chatId,
              leadId: alert.leadId,
              initialView: 'chat',
            });
          }
        }}
      />

      {vm.reviewDialLeadId && (
        <CallReviewModal
          leadId={vm.reviewDialLeadId}
          isOpen={Boolean(vm.reviewDialLeadId)}
          onClose={() => vm.setReviewDialLeadId(null)}
          onCallSuccess={() => {
            vm.setReviewDialLeadId(null);
            toast.success('Outbound consultation call initiated!');
          }}
        />
      )}

      {callTools && !vm.resolvedDrawer && (
        <ChatWidget
          inline={false}
          initialOpen={false}
          apiEndpoint="/api/new-live-chat"
          proactive={true}
        />
      )}
    </div>
  );
}
