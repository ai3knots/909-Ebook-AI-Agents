'use client';

import React from 'react';
import toast from 'react-hot-toast';
import CallReviewModal from '@/app/leads/[id]/CallReviewModal';
import UnifiedSlideOverDrawer from '../../new-live-chat/components/UnifiedSlideOverDrawer';
import DeleteConfirmationModal from '../../new-live-chat/components/DeleteConfirmationModal';
import CallTriggeredModal from '../../new-live-chat/components/CallTriggeredModal';
import LiveActivityCenterToast from '../../new-live-chat/components/LiveActivityCenterToast';

interface LiveStatsOverlaysProps {
  vm: any;
}

export default function LiveStatsOverlays({ vm }: LiveStatsOverlaysProps) {
  return (
    <>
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
      />

      <CallTriggeredModal
        alert={vm.callTriggeredAlert}
        onClose={() => vm.setCallTriggeredAlert(null)}
        onOpenDrawer={(sessionId) => {
          const matchingChat = vm.chats.find((c: any) => c.senderPsid === sessionId);
          if (matchingChat) {
            vm.openUnifiedDrawer({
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

      <DeleteConfirmationModal
        deleteModal={vm.deleteModal}
        setDeleteModal={vm.setDeleteModal}
        isDeleting={vm.isDeleting}
        onConfirmDelete={vm.handleConfirmDelete}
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
    </>
  );
}
