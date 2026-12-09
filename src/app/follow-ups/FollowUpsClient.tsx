"use client";

import React, { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import toast from "react-hot-toast";
import { ShieldAlert } from "lucide-react";
import { updateEmailApprovalSettingAction } from "@/actions/followUpEmail.actions";
import type { ResolvedFollowUpSettings } from "@/lib/followUp/config";
import type { DraftView, BlockedChatView } from "@/lib/followUp/drafts";
import type { CompletedFollowUpView, ScheduledCallView } from "@/actions/followUp.actions";
import FollowUpSettingsPanel from "@/components/FollowUpSettingsPanel";
import {
  CallFollowUpSubFilter,
  ChatFollowUpSubFilter,
  countCompletedByStatus,
  countOverdueCalls,
  filterCompletedFollowUps,
  filterDraftsByQuery,
  filterScheduledCalls,
  FollowUpMainTab,
} from "./helpers/followUpFilters";
import FollowUpsHeader from "./components/FollowUpsHeader";
import FollowUpsTabBar from "./components/FollowUpsTabBar";
import ChatFollowUpsTab from "./components/ChatFollowUpsTab";
import CallFollowUpsTab from "./components/CallFollowUpsTab";
import CompletedFollowUpsTab from "./components/CompletedFollowUpsTab";

interface Props {
  settings: ResolvedFollowUpSettings;
  actionableDrafts: DraftView[];
  dryRunDrafts: DraftView[];
  blockedChats: BlockedChatView[];
  scheduledCalls: ScheduledCallView[];
  completedFollowUps: CompletedFollowUpView[];
  initialEmailApprovalRequired?: boolean;
  initialTab?: FollowUpMainTab;
  loadError: string | null;
}

export default function FollowUpsClient({
  settings,
  actionableDrafts,
  dryRunDrafts,
  blockedChats,
  scheduledCalls,
  completedFollowUps,
  initialEmailApprovalRequired = true,
  initialTab = "chat",
  loadError,
}: Props) {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<FollowUpMainTab>(initialTab);
  const [showSettings, setShowSettings] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [emailApprovalRequired, setEmailApprovalRequired] = useState(initialEmailApprovalRequired);
  const [togglingEmailApproval, setTogglingEmailApproval] = useState(false);
  const [chatFilter, setChatFilter] = useState<ChatFollowUpSubFilter>("actionable");
  const [callFilter, setCallFilter] = useState<CallFollowUpSubFilter>("all");
  const [completedFilter, setCompletedFilter] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState("");

  const handleToggleEmailApproval = async () => {
    setTogglingEmailApproval(true);
    try {
      const res = await updateEmailApprovalSettingAction(!emailApprovalRequired);
      if (!res.success) {
        toast.error(res.error || "Failed to update email approval setting");
        return;
      }
      setEmailApprovalRequired(Boolean(res.emailHumanApprovalRequired));
      toast.success(
        res.emailHumanApprovalRequired
          ? "Email Human Approval: ON (CRM drafts require approval)"
          : "Email Human Approval: OFF (Alex sends emails directly)"
      );
      router.refresh();
    } finally {
      setTogglingEmailApproval(false);
    }
  };

  const handleRefresh = () => {
    setIsRefreshing(true);
    router.refresh();
    setTimeout(() => setIsRefreshing(false), 800);
  };

  const filteredActionable = useMemo(
    () => filterDraftsByQuery(actionableDrafts, searchQuery),
    [actionableDrafts, searchQuery]
  );
  const filteredDryRun = useMemo(
    () => filterDraftsByQuery(dryRunDrafts, searchQuery),
    [dryRunDrafts, searchQuery]
  );
  const overdueCallsCount = useMemo(() => countOverdueCalls(scheduledCalls), [scheduledCalls]);
  const filteredCalls = useMemo(
    () => filterScheduledCalls(scheduledCalls, callFilter, searchQuery),
    [scheduledCalls, callFilter, searchQuery]
  );
  const completedStatusCounts = useMemo(
    () => countCompletedByStatus(completedFollowUps),
    [completedFollowUps]
  );
  const filteredCompleted = useMemo(
    () => filterCompletedFollowUps(completedFollowUps, completedFilter, searchQuery),
    [completedFollowUps, completedFilter, searchQuery]
  );

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      <FollowUpsHeader
        emailApprovalRequired={emailApprovalRequired}
        togglingEmailApproval={togglingEmailApproval}
        onToggleEmailApproval={handleToggleEmailApproval}
        isRefreshing={isRefreshing}
        onRefresh={handleRefresh}
        showSettings={showSettings}
        onToggleSettings={() => setShowSettings((prev) => !prev)}
      />

      {showSettings && (
        <FollowUpSettingsPanel
          mode={settings.mode}
          messengerEnabled={settings.channels.messenger}
          instagramEnabled={settings.channels.instagram}
          circuitOpen={settings.circuitOpen}
          circuitReason={settings.circuitReason}
          readReceiptsSince={
            settings.readReceiptsSince ? settings.readReceiptsSince.toISOString() : null
          }
          lastHourAutoSendEnabled={settings.lastHourAutoSendEnabled ?? true}
          seenAfterHours={settings.seenAfterHours ?? 7}
          unseenAfterHours={settings.unseenAfterHours ?? 4}
          onClose={() => setShowSettings(false)}
        />
      )}

      {loadError && (
        <div className="flex items-center gap-2 text-sm font-semibold text-red-700 bg-red-50 border border-red-200 rounded-xl px-4 py-3">
          <ShieldAlert className="w-4 h-4 shrink-0 text-red-600" />
          <span>Could not load follow-up records: {loadError}</span>
        </div>
      )}

      <FollowUpsTabBar
        activeTab={activeTab}
        onSelectTab={(tab) => {
          setActiveTab(tab);
          setSearchQuery("");
        }}
        actionableDraftsCount={actionableDrafts.length}
        scheduledCallsCount={scheduledCalls.length}
        overdueCallsCount={overdueCallsCount}
        completedCount={completedFollowUps.length}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
      />

      {activeTab === "chat" && (
        <ChatFollowUpsTab
          chatFilter={chatFilter}
          onChangeFilter={setChatFilter}
          totalActionableCount={actionableDrafts.length}
          totalDryRunCount={dryRunDrafts.length}
          filteredActionable={filteredActionable}
          filteredDryRun={filteredDryRun}
          blockedChats={blockedChats}
        />
      )}

      {activeTab === "call" && (
        <CallFollowUpsTab
          callFilter={callFilter}
          onChangeFilter={setCallFilter}
          totalScheduledCount={scheduledCalls.length}
          overdueCallsCount={overdueCallsCount}
          filteredCalls={filteredCalls}
        />
      )}

      {activeTab === "completed" && (
        <CompletedFollowUpsTab
          completedFilter={completedFilter}
          onChangeFilter={setCompletedFilter}
          totalCount={completedFollowUps.length}
          statusCounts={completedStatusCounts}
          filteredCompleted={filteredCompleted}
        />
      )}
    </div>
  );
}
