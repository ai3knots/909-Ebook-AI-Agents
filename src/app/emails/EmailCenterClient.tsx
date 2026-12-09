"use client";

import React, { useState, useTransition } from "react";
import Link from "next/link";
import toast from "react-hot-toast";
import {
  Mail,
  Inbox,
  Send,
  FileEdit,
  RefreshCw,
  CheckCircle2,
  User,
  ExternalLink,
  ChevronRight,
  Trash2,
  Paperclip,
} from "lucide-react";
import {
  EmailListItemView,
  EmailCountsSummary,
  syncEmailsAction,
  getEmailsAction,
  approveAndSendDraftAction,
  dismissLeadDraftAction,
} from "@/actions/emailCenter.actions";
import {
  Badge,
  Button,
  ConfirmModal,
  EmptyState,
  SearchInput,
} from "@/components/ui";
import { getAuthorName } from "@/lib/shared";
import EmailThreadModal from "./EmailThreadModal";
import LeadContextEmailModal from "@/app/leads/[id]/LeadContextEmailModal";
import ComposeEmailModal from "./ComposeEmailModal";
import LinkEmailToLeadModal from "./LinkEmailToLeadModal";

interface Props {
  initialTab?: "inbox" | "sent" | "drafts";
  initialItems: EmailListItemView[];
  initialCounts: EmailCountsSummary;
  connectedMailbox?: string;
}

export default function EmailCenterClient({
  initialTab = "inbox",
  initialItems,
  initialCounts,
  connectedMailbox = "",
}: Props) {
  const [activeTab, setActiveTab] = useState<"inbox" | "sent" | "drafts">(initialTab);
  const [items, setItems] = useState<EmailListItemView[]>(initialItems);
  const [counts, setCounts] = useState<EmailCountsSummary>(initialCounts);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<"all" | "unread" | "matched">("all");
  const [isPending, startTransition] = useTransition();
  const [isSyncing, setIsSyncing] = useState(false);

  // Thread viewing modal
  const [selectedThreadItem, setSelectedThreadItem] = useState<EmailListItemView | null>(null);

  // Compose new email modal (Lead-Linked or Independent)
  const [isComposeOpen, setIsComposeOpen] = useState(false);

  // Link independent email to lead modal
  const [linkingEmailItem, setLinkingEmailItem] = useState<EmailListItemView | null>(null);

  // Edit / Dismiss draft modal states
  const [editingDraftLead, setEditingDraftLead] = useState<any | null>(null);
  const [approvingDraftId, setApprovingDraftId] = useState<string | null>(null);
  const [dismissDraftLeadId, setDismissDraftLeadId] = useState<string | null>(null);
  const [isDismissingDraft, setIsDismissingDraft] = useState(false);

  // Fetch emails when tab, filter, or search changes
  const loadEmails = (tab = activeTab, filterVal = filter, searchVal = search) => {
    startTransition(async () => {
      const res = await getEmailsAction({
        tab,
        filter: filterVal,
        search: searchVal,
      });
      if (res.success) {
        setItems(res.items);
        setCounts(res.counts);
      } else {
        toast.error(res.error || "Failed to load emails");
      }
    });
  };

  const handleTabChange = (newTab: "inbox" | "sent" | "drafts") => {
    setActiveTab(newTab);
    loadEmails(newTab, filter, search);
  };

  const handleFilterChange = (newFilter: "all" | "unread" | "matched") => {
    setFilter(newFilter);
    loadEmails(activeTab, newFilter, search);
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    loadEmails(activeTab, filter, search);
  };

  // Sync Inbox handler
  const handleSyncInbox = async () => {
    setIsSyncing(true);
    try {
      const res = await syncEmailsAction();
      if (res.success) {
        toast.success(
          res.newCount > 0
            ? `Sync complete! ${res.newCount} new email(s) received.`
            : "Inbox is up to date. No new emails."
        );
        loadEmails(activeTab, filter, search);
      } else {
        toast.error(res.error || "IMAP sync failed");
      }
    } catch (err: any) {
      toast.error(err.message || "Sync encountered an error");
    } finally {
      setIsSyncing(false);
    }
  };

  // 1-Click Approve & Send Draft
  const handleApproveDraft = async (leadId: string) => {
    setApprovingDraftId(leadId);
    try {
      const res = await approveAndSendDraftAction(leadId);
      if (res.success) {
        toast.success("Draft approved and sent via email!");
        loadEmails(activeTab, filter, search);
      } else {
        toast.error(res.error || "Failed to send draft");
      }
    } catch (err: any) {
      toast.error(err.message || "Approval failed");
    } finally {
      setApprovingDraftId(null);
    }
  };

  // Confirm Discard Draft
  const handleConfirmDismissDraft = async () => {
    if (!dismissDraftLeadId) return;
    setIsDismissingDraft(true);
    try {
      const res = await dismissLeadDraftAction(dismissDraftLeadId);
      if (res.success) {
        toast.success("Draft dismissed.");
        setDismissDraftLeadId(null);
        loadEmails(activeTab, filter, search);
      } else {
        toast.error(res.error || "Failed to dismiss");
      }
    } catch (err: any) {
      toast.error(err.message || "Failed to dismiss");
    } finally {
      setIsDismissingDraft(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Banner / Header */}
      <div className="bg-white rounded-3xl p-6 sm:p-8 border border-slate-200 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-6">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <span className="p-2 rounded-xl bg-amber-50 text-amber-600 border border-amber-200">
              <Mail size={20} />
            </span>
            <span className="text-xs font-bold text-amber-600 uppercase tracking-widest">
              Email Communications
            </span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
            Email Center &amp; Inbox
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 font-medium mt-1">
            Connected Mailbox:{" "}
            <span className="font-mono font-bold text-slate-700">
              {connectedMailbox}
            </span>
          </p>
        </div>

        {/* Top Header Actions */}
        <div className="flex items-center gap-3 flex-wrap">
          <Button
            variant="secondary"
            size="md"
            loading={isSyncing}
            loadingText="Checking..."
            leftIcon={<RefreshCw size={15} />}
            onClick={handleSyncInbox}
            className="rounded-2xl bg-slate-100 hover:bg-slate-200 border-transparent"
          >
            Sync Inbox
          </Button>

          <Button
            variant="primary"
            size="md"
            leftIcon={<Send size={15} />}
            onClick={() => setIsComposeOpen(true)}
            className="rounded-2xl px-5"
          >
            Compose New Email
          </Button>
        </div>
      </div>

      {/* Main Tabs Navigation */}
      <div className="bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="p-4 sm:p-6 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          {/* Tab Buttons */}
          <div className="flex items-center gap-2 overflow-x-auto pb-1 sm:pb-0">
            {/* Inbox */}
            <button
              onClick={() => handleTabChange("inbox")}
              className={`px-4 py-2 rounded-2xl font-extrabold text-xs sm:text-sm flex items-center gap-2 transition-all cursor-pointer ${
                activeTab === "inbox"
                  ? "bg-amber-500 text-white shadow-xs"
                  : "bg-slate-100 text-slate-600 hover:bg-slate-200"
              }`}
            >
              <Inbox size={16} />
              <span>Inbox</span>
              {counts.unreadInboxCount > 0 ? (
                <span className="px-1.5 py-0.5 rounded-full text-[10px] font-extrabold bg-white text-amber-800">
                  {counts.unreadInboxCount} new
                </span>
              ) : (
                <span className="text-xs opacity-75">({counts.inboxCount})</span>
              )}
            </button>

            {/* Sent */}
            <button
              onClick={() => handleTabChange("sent")}
              className={`px-4 py-2 rounded-2xl font-extrabold text-xs sm:text-sm flex items-center gap-2 transition-all cursor-pointer ${
                activeTab === "sent"
                  ? "bg-amber-500 text-white shadow-xs"
                  : "bg-slate-100 text-slate-600 hover:bg-slate-200"
              }`}
            >
              <Send size={15} />
              <span>Sent</span>
              <span className="text-xs opacity-75">({counts.sentCount})</span>
            </button>

            {/* Drafts */}
            <button
              onClick={() => handleTabChange("drafts")}
              className={`px-4 py-2 rounded-2xl font-extrabold text-xs sm:text-sm flex items-center gap-2 transition-all cursor-pointer ${
                activeTab === "drafts"
                  ? "bg-amber-500 text-white shadow-xs"
                  : "bg-slate-100 text-slate-600 hover:bg-slate-200"
              }`}
            >
              <FileEdit size={15} />
              <span>Drafts (Pending Review)</span>
              {counts.draftsCount > 0 && (
                <span
                  className={`px-1.5 py-0.5 rounded-full text-[10px] font-extrabold ${
                    activeTab === "drafts"
                      ? "bg-white text-amber-800"
                      : "bg-amber-100 text-amber-800"
                  }`}
                >
                  {counts.draftsCount}
                </span>
              )}
            </button>
          </div>

          {/* Search & Filter Bar */}
          <div className="flex items-center gap-2">
            <form onSubmit={handleSearchSubmit}>
              <SearchInput
                value={search}
                onChange={(val) => {
                  setSearch(val);
                  if (val === "") loadEmails(activeTab, filter, "");
                }}
                placeholder="Search subject, author, email..."
                ariaLabel="Search emails"
                className="w-44 sm:w-60 min-w-0 flex-none"
              />
            </form>

            {activeTab === "inbox" && (
              <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl">
                <button
                  type="button"
                  onClick={() => handleFilterChange("all")}
                  className={`px-2.5 py-1 text-[11px] font-bold rounded-lg transition-colors cursor-pointer ${
                    filter === "all"
                      ? "bg-white text-slate-900 shadow-2xs"
                      : "text-slate-500 hover:text-slate-900"
                  }`}
                >
                  All
                </button>
                <button
                  type="button"
                  onClick={() => handleFilterChange("unread")}
                  className={`px-2.5 py-1 text-[11px] font-bold rounded-lg transition-colors cursor-pointer ${
                    filter === "unread"
                      ? "bg-white text-slate-900 shadow-2xs"
                      : "text-slate-500 hover:text-slate-900"
                  }`}
                >
                  Unread
                </button>
                <button
                  type="button"
                  onClick={() => handleFilterChange("matched")}
                  className={`px-2.5 py-1 text-[11px] font-bold rounded-lg transition-colors cursor-pointer ${
                    filter === "matched"
                      ? "bg-white text-slate-900 shadow-2xs"
                      : "text-slate-500 hover:text-slate-900"
                  }`}
                >
                  Matched Leads
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Tab Content */}
        <div className="divide-y divide-slate-100">
          {isPending ? (
            <div className="py-24 flex flex-col items-center justify-center text-slate-400 gap-2">
              <RefreshCw size={24} className="animate-spin text-amber-500" />
              <span className="text-xs font-bold">Loading emails...</span>
            </div>
          ) : items.length === 0 ? (
            <EmptyState
              icon={<Mail size={22} />}
              title={
                activeTab === "inbox"
                  ? "No Incoming Emails"
                  : activeTab === "sent"
                  ? "No Sent Emails Found"
                  : "No Pending Drafts"
              }
              description={
                activeTab === "inbox"
                  ? "Click 'Sync Inbox' above to fetch new incoming client messages from the mail server."
                  : activeTab === "sent"
                  ? "Dispatched AI follow-up emails and consultant messages will be displayed here."
                  : "Drafts generated by AI or waiting for human approval will appear here."
              }
              className="py-20"
            />
          ) : (
            items.map((item) => {
              const isUnread = item.status === "unread";
              const leadFullName = item.lead ? getAuthorName(item.lead) : "";
              const authorName = item.lead
                ? leadFullName
                : item.from.name || item.from.address;

              // Draft Card Layout
              if (item.direction === "draft") {
                const leadId = item.lead?._id || "";
                const isApproving = approvingDraftId === leadId;

                return (
                  <div
                    key={item._id}
                    className="p-5 sm:p-6 hover:bg-amber-50/30 transition-colors flex flex-col md:flex-row md:items-center justify-between gap-4"
                  >
                    <div className="space-y-1.5 max-w-3xl">
                      <div className="flex items-center gap-2 flex-wrap">
                        <Badge tone="warning" className="text-[10px] uppercase tracking-wider rounded-md">
                          Draft • Approval Required
                        </Badge>
                        {item.scenario && (
                          <Badge tone="neutral" className="text-[10px] uppercase tracking-wider rounded-md">
                            {item.scenario.replace(/_/g, " ")}
                          </Badge>
                        )}
                        {item.lead && (
                          <Link
                            href={`/leads/${item.lead._id}`}
                            className="text-xs font-bold text-indigo-600 hover:text-indigo-800 flex items-center gap-1"
                          >
                            <User size={12} />
                            {leadFullName}
                          </Link>
                        )}
                        {item.to[0]?.address && (
                          <span className="text-xs text-slate-500 font-mono">
                            To: {item.to[0].address}
                          </span>
                        )}
                      </div>

                      <h4 className="text-sm font-extrabold text-slate-900">
                        {item.subject}
                      </h4>
                      <p className="text-xs text-slate-600 font-medium line-clamp-2">
                        {item.snippet}
                      </p>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {/* Review & Edit */}
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => setEditingDraftLead(item.lead)}
                      >
                        Review &amp; Edit
                      </Button>

                      {/* 1-Click Approve & Send */}
                      <Button
                        variant="primary"
                        size="sm"
                        loading={isApproving}
                        loadingText="Sending..."
                        leftIcon={<Send size={13} />}
                        onClick={() => handleApproveDraft(leadId)}
                      >
                        Approve &amp; Send
                      </Button>

                      {/* Discard */}
                      <button
                        type="button"
                        onClick={() => setDismissDraftLeadId(leadId)}
                        className="p-2 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-xl transition-colors cursor-pointer"
                        title="Dismiss Draft"
                      >
                        <Trash2 size={16} />
                      </button>
                    </div>
                  </div>
                );
              }

              // Inbox / Sent Rows
              return (
                <div
                  key={item._id}
                  onClick={() => setSelectedThreadItem(item)}
                  className={`p-4 sm:p-5 flex items-center justify-between gap-4 cursor-pointer transition-colors ${
                    isUnread
                      ? "bg-amber-50/40 hover:bg-amber-50/70 font-semibold"
                      : "hover:bg-slate-50/80"
                  }`}
                >
                  <div className="flex items-center gap-3 sm:gap-4 min-w-0 flex-1">
                    {/* Unread Indicator */}
                    <div className="shrink-0">
                      {item.direction === "inbound" ? (
                        isUnread ? (
                          <div className="w-2.5 h-2.5 rounded-full bg-amber-500 ring-4 ring-amber-100" />
                        ) : (
                          <div className="w-2.5 h-2.5 rounded-full bg-slate-300" />
                        )
                      ) : (
                        <div className="w-2.5 h-2.5 rounded-full bg-emerald-500" />
                      )}
                    </div>

                    {/* Sender / Recipient & Matched Lead */}
                    <div className="w-36 sm:w-48 shrink-0 truncate">
                      <div className="text-xs sm:text-sm font-extrabold text-slate-900 truncate">
                        {item.direction === "inbound"
                          ? authorName
                          : `To: ${item.lead ? leadFullName : item.to[0]?.name || item.to[0]?.address}`}
                      </div>
                      <div className="text-[11px] text-slate-500 truncate font-mono">
                        {item.direction === "inbound"
                          ? item.from.address
                          : item.to[0]?.address}
                      </div>
                    </div>

                    {/* Subject & Snippet */}
                    <div className="min-w-0 flex-1 hidden md:block">
                      <div className="flex items-center gap-2">
                        <span className="text-xs sm:text-sm font-extrabold text-slate-900 truncate">
                          {item.subject}
                        </span>
                        {item.scenario && (
                          <span className="px-1.5 py-0.5 rounded text-[9px] uppercase tracking-wider bg-slate-100 text-slate-600 font-bold border border-slate-200">
                            {item.scenario.replace(/_/g, " ")}
                          </span>
                        )}
                        {item.hasReply && item.direction === "outbound" && (
                          <span className="px-1.5 py-0.5 rounded text-[10px] font-extrabold bg-emerald-100 text-emerald-800 border border-emerald-200 flex items-center gap-1">
                            <CheckCircle2 size={11} /> Client Replied
                          </span>
                        )}
                        {Array.isArray(item.attachments) && item.attachments.length > 0 && (
                          <span
                            title={`${item.attachments.length} attachment(s)`}
                            className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-slate-100 text-slate-700 border border-slate-200 flex items-center gap-1"
                          >
                            <Paperclip size={10} className="text-amber-600" />
                            <span>{item.attachments.length}</span>
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-500 truncate font-medium mt-0.5">
                        {item.snippet}
                      </p>
                    </div>
                  </div>

                  {/* Right side: Lead Badge & Timestamp */}
                  <div className="flex items-center gap-3 shrink-0">
                    {item.lead ? (
                      <Link
                        href={`/leads/${item.lead._id}`}
                        onClick={(e) => e.stopPropagation()}
                        className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-[11px] font-extrabold bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 transition-colors shadow-2xs"
                        title={`View ${item.lead.firstName}'s CRM profile`}
                      >
                        <User size={12} className="text-indigo-600" />
                        <span>{leadFullName}</span>
                        <ExternalLink size={10} className="text-indigo-400" />
                      </Link>
                    ) : (
                      <div
                        className="hidden sm:flex items-center gap-1.5"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <span className="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-slate-100 text-slate-500">
                          Independent
                        </span>
                        <button
                          type="button"
                          onClick={() => setLinkingEmailItem(item)}
                          className="px-2 py-0.5 rounded-md text-[10px] font-bold text-amber-700 bg-amber-50 hover:bg-amber-100 border border-amber-200 transition-colors cursor-pointer"
                        >
                          Link Lead
                        </button>
                      </div>
                    )}

                    <span className="text-[11px] text-slate-400 font-medium whitespace-nowrap">
                      {item.sentAt
                        ? new Date(item.sentAt).toLocaleDateString("en-US", {
                            month: "short",
                            day: "numeric",
                          })
                        : ""}
                    </span>

                    <ChevronRight size={16} className="text-slate-400" />
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Compose New Email Modal (Lead-Linked or Independent) */}
      {isComposeOpen && (
        <ComposeEmailModal
          isOpen={isComposeOpen}
          onClose={() => setIsComposeOpen(false)}
          onEmailSent={() => loadEmails(activeTab, filter, search)}
        />
      )}

      {/* Link Email Thread to Lead Modal */}
      {linkingEmailItem && (
        <LinkEmailToLeadModal
          emailId={linkingEmailItem._id}
          emailSubject={linkingEmailItem.subject}
          senderAddress={
            linkingEmailItem.direction === "inbound"
              ? linkingEmailItem.from.address
              : linkingEmailItem.to[0]?.address || ""
          }
          onClose={() => setLinkingEmailItem(null)}
          onLinked={() => loadEmails(activeTab, filter, search)}
        />
      )}

      {/* Email Thread Slide-Over / Modal */}
      {selectedThreadItem && (
        <EmailThreadModal
          initialItem={selectedThreadItem}
          onClose={() => setSelectedThreadItem(null)}
          onThreadUpdated={() => loadEmails(activeTab, filter, search)}
        />
      )}

      {/* Review & Edit Draft Modal */}
      {editingDraftLead && (
        <LeadContextEmailModal
          isOpen={Boolean(editingDraftLead)}
          leadId={editingDraftLead._id}
          onClose={() => setEditingDraftLead(null)}
          onSuccess={() => {
            setEditingDraftLead(null);
            loadEmails(activeTab, filter, search);
          }}
        />
      )}

      {/* Dismiss Draft Confirmation */}
      <ConfirmModal
        isOpen={Boolean(dismissDraftLeadId)}
        onClose={() => {
          if (!isDismissingDraft) setDismissDraftLeadId(null);
        }}
        onConfirm={handleConfirmDismissDraft}
        title="Dismiss Email Draft?"
        message="Are you sure you want to dismiss this pending email draft?"
        confirmText="Dismiss Draft"
        variant="danger"
        isLoading={isDismissingDraft}
      />
    </div>
  );
}
