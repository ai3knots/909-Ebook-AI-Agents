"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import Link from "next/link";
import {
  Plus,
  Clock,
  BookOpen,
  Calendar,
  Filter,
  RotateCcw,
  Loader2,
  Trash2,
} from "lucide-react";
import toast from "react-hot-toast";
import ImportLeadsModal from "@/components/ImportLeadsModal";
import LeadStandingSelector from "@/components/leads/LeadStandingSelector";
import ConfirmModal from "@/components/ConfirmModal";
import DeleteLeadButton from "./DeleteLeadButton";
import {
  Avatar,
  Badge,
  Button,
  ChannelBadge,
  PpcOriginBadge,
  EmptyState,
  PaginationBar,
  SearchInput,
  StatusBadge,
} from "@/components/ui";
import {
  CHANNEL_FILTER_OPTIONS,
  formatShortDate,
  getAuthorName,
} from "@/lib/shared";
import { formatCallbackDisplay } from "@/lib/callScheduleHelper";
import {
  getFilteredLeads,
  deleteLeadsBulk,
  bulkUpdateLeadStandingAction,
} from "@/actions/lead.actions";
import type { LeadStanding } from "@/models/Lead";

interface LeadsDirectoryClientProps {
  initialLeads: any[];
  initialTotalCount: number;
  initialPage: number;
  initialPageSize: number;
  initialTotalPages: number;
  currentAgentId: string;
}

const DATE_PRESET_OPTIONS = [
  { key: "all", label: "All Dates" },
  { key: "today", label: "Today" },
  { key: "yesterday", label: "Yesterday" },
  { key: "7d", label: "Last 7 Days" },
  { key: "30d", label: "Last 30 Days" },
  { key: "custom", label: "Custom Range" },
] as const;

const STATUS_OPTIONS = [
  { key: "all", label: "All Statuses" },
  { key: "pending", label: "Pending" },
  { key: "completed", label: "Completed" },
  { key: "failed", label: "Failed" },
  { key: "voicemail", label: "Voicemail" },
  { key: "scheduled", label: "Scheduled" },
  { key: "in_progress", label: "In Progress" },
  { key: "not_interested", label: "Not Interested" },
] as const;

const STANDING_OPTIONS = [
  { key: "all", label: "All Standings" },
  { key: "open", label: "Open" },
  { key: "closed", label: "Closed" },
  { key: "dead", label: "Dead" },
] as const;

export default function LeadsDirectoryClient({
  initialLeads,
  initialTotalCount,
  initialPage,
  initialPageSize,
  initialTotalPages,
  currentAgentId,
}: LeadsDirectoryClientProps) {
  const [leads, setLeads] = useState<any[]>(initialLeads);
  const [totalCount, setTotalCount] = useState<number>(initialTotalCount);
  const [page, setPage] = useState<number>(initialPage);
  const [pageSize, setPageSize] = useState<number>(initialPageSize);
  const [totalPages, setTotalPages] = useState<number>(initialTotalPages);
  const [isLoading, setIsLoading] = useState<boolean>(false);

  // Filter states
  const [searchInput, setSearchInput] = useState<string>("");
  const [debouncedSearch, setDebouncedSearch] = useState<string>("");
  const [channel, setChannel] = useState<string>("all");
  const [status, setStatus] = useState<string>("all");
  const [standing, setStanding] = useState<string>("all");
  const [datePreset, setDatePreset] = useState<string>("all");
  const [dateFrom, setDateFrom] = useState<string>("");
  const [dateTo, setDateTo] = useState<string>("");

  // Bulk selection states
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [isBulkDeleteOpen, setIsBulkDeleteOpen] = useState<boolean>(false);
  const [isBulkDeleting, setIsBulkDeleting] = useState<boolean>(false);
  const [isBulkUpdatingStanding, setIsBulkUpdatingStanding] = useState<boolean>(false);
  const selectAllRef = useRef<HTMLInputElement>(null);

  const isFirstRender = useRef(true);
  const requestSeq = useRef(0);

  // Debounce search input
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const fetchLeads = useCallback(
    async (opts?: { overridePage?: number; overridePageSize?: number }) => {
      const seq = ++requestSeq.current;
      setIsLoading(true);
      try {
        const res = await getFilteredLeads({
          search: debouncedSearch,
          channel,
          status,
          standing,
          datePreset,
          dateFrom: datePreset === "custom" ? dateFrom : undefined,
          dateTo: datePreset === "custom" ? dateTo : undefined,
          page: opts?.overridePage ?? page,
          pageSize: opts?.overridePageSize ?? pageSize,
        });
        if (seq !== requestSeq.current) return;
        setLeads(res.leads);
        setTotalCount(res.totalCount);
        setPage(res.page);
        setPageSize(res.pageSize);
        setTotalPages(res.totalPages);
      } catch (err) {
        console.error("Failed to fetch filtered leads:", err);
      } finally {
        if (seq === requestSeq.current) {
          setIsLoading(false);
        }
      }
    },
    [debouncedSearch, channel, status, standing, datePreset, dateFrom, dateTo, page, pageSize]
  );

  // Refetch whenever filters/pagination change (skip initial SSR mount)
  useEffect(() => {
    if (isFirstRender.current) {
      isFirstRender.current = false;
      return;
    }
    fetchLeads();
  }, [fetchLeads]);

  const hasActiveFilters =
    Boolean(debouncedSearch) ||
    channel !== "all" ||
    status !== "all" ||
    standing !== "all" ||
    datePreset !== "all" ||
    Boolean(dateFrom) ||
    Boolean(dateTo);

  const handleResetFilters = () => {
    setSearchInput("");
    setDebouncedSearch("");
    setChannel("all");
    setStatus("all");
    setStanding("all");
    setDatePreset("all");
    setDateFrom("");
    setDateTo("");
    setPage(1);
  };

  // Keep selection synced to visible leads on the current page
  const visibleLeadIds = leads.map((l: any) => String(l._id));
  const selectedOnPageCount = visibleLeadIds.filter((id) => selectedIds.has(id)).length;
  const allOnPageSelected = visibleLeadIds.length > 0 && selectedOnPageCount === visibleLeadIds.length;
  const someOnPageSelected = selectedOnPageCount > 0 && !allOnPageSelected;

  useEffect(() => {
    if (selectAllRef.current) {
      selectAllRef.current.indeterminate = someOnPageSelected;
    }
  }, [someOnPageSelected]);

  const toggleSelectAllOnPage = () => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (allOnPageSelected) {
        visibleLeadIds.forEach((id) => next.delete(id));
      } else {
        visibleLeadIds.forEach((id) => next.add(id));
      }
      return next;
    });
  };

  const toggleSelectOne = (leadId: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(leadId)) {
        next.delete(leadId);
      } else {
        next.add(leadId);
      }
      return next;
    });
  };

  const handleConfirmBulkDelete = async () => {
    const ids = Array.from(selectedIds);
    if (ids.length === 0) return;

    setIsBulkDeleting(true);
    toast.loading(`Deleting ${ids.length} lead${ids.length === 1 ? "" : "s"}...`, {
      id: "bulk-delete-leads",
    });

    try {
      const res = await deleteLeadsBulk(ids);
      if (res.success) {
        const count = res.deletedCount ?? ids.length;
        toast.success(`Deleted ${count} lead${count === 1 ? "" : "s"} successfully`, {
          id: "bulk-delete-leads",
        });
        setSelectedIds(new Set());
        setIsBulkDeleteOpen(false);
        const remainingOnPage = leads.length - selectedOnPageCount;
        const targetPage = remainingOnPage <= 0 && page > 1 ? page - 1 : page;
        if (targetPage !== page) {
          setPage(targetPage);
        } else {
          await fetchLeads({ overridePage: targetPage });
        }
      } else {
        toast.error(res.error || "Failed to delete selected leads", {
          id: "bulk-delete-leads",
        });
      }
    } catch (err: any) {
      toast.error(err?.message || "Failed to delete selected leads", {
        id: "bulk-delete-leads",
      });
    } finally {
      setIsBulkDeleting(false);
    }
  };

  const handleBulkStandingUpdate = async (nextStanding: LeadStanding) => {
    const ids = Array.from(selectedIds);
    if (ids.length === 0 || isBulkUpdatingStanding) return;

    setIsBulkUpdatingStanding(true);
    toast.loading(`Updating ${ids.length} lead${ids.length === 1 ? "" : "s"} to ${nextStanding}...`, {
      id: "bulk-standing-leads",
    });

    try {
      const res = await bulkUpdateLeadStandingAction(ids, nextStanding);
      if (res.success) {
        toast.success(
          nextStanding === "dead"
            ? `Marked ${ids.length} lead${ids.length === 1 ? "" : "s"} Dead — automated actions paused`
            : `Updated ${ids.length} lead${ids.length === 1 ? "" : "s"} to ${nextStanding.charAt(0).toUpperCase() + nextStanding.slice(1)}`,
          { id: "bulk-standing-leads" }
        );
        setSelectedIds(new Set());
        await fetchLeads();
      } else {
        toast.error(res.error || "Failed to update lead standing", {
          id: "bulk-standing-leads",
        });
      }
    } catch (err: any) {
      toast.error(err?.message || "Failed to update lead standing", {
        id: "bulk-standing-leads",
      });
    } finally {
      setIsBulkUpdatingStanding(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden p-6 md:p-7 mt-4">
        {/* Header with Add Lead and Excel Import */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-5">
          <div>
            <div className="flex items-center gap-2.5 flex-wrap">
              <h3 className="text-[1.2rem] font-black text-slate-900">
                Leads & Author Directory
              </h3>
              <Badge tone="neutral">
                {totalCount.toLocaleString()} {totalCount === 1 ? "lead" : "leads"}
              </Badge>
            </div>
            <p className="text-xs text-slate-500 font-medium mt-0.5">
              Manage prospective authors, review conversation context, and trigger batch or manual AI calls
            </p>
          </div>

          <div className="flex items-center gap-3">
            <ImportLeadsModal currentAgentId={currentAgentId} />
            <Link
              href="/leads/create"
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 bg-gradient-to-r from-amber-500 via-amber-600 to-orange-600 hover:opacity-95 text-white rounded-xl font-bold text-sm transition-all shadow-[0_4px_12px_rgba(245,158,11,0.3)] hover:-translate-y-px hover:shadow-[0_6px_16px_rgba(245,158,11,0.4)]"
            >
              <Plus size={18} />
              Add Lead
            </Link>
          </div>
        </div>

        {/* Search & Filter Toolbar */}
        <div className="bg-slate-50/80 border border-slate-200/80 rounded-xl p-4 mb-5 space-y-3.5">
          {/* Row 1: Search + Date-wise + Status + Reset */}
          <div className="flex flex-col lg:flex-row lg:items-center gap-3">
            {/* Search Input */}
            <SearchInput
              value={searchInput}
              onChange={(val) => {
                setSearchInput(val);
                if (val === "") setDebouncedSearch("");
                setPage(1);
              }}
              placeholder="Search name, phone, email, book topic, batch..."
              ariaLabel="Search leads"
            />

            {/* Date-wise Preset Select */}
            <div className="flex items-center gap-2 flex-wrap">
              <div className="relative flex items-center">
                <Calendar
                  size={14}
                  className="absolute left-3 text-slate-400 pointer-events-none"
                />
                <select
                  value={datePreset}
                  onChange={(e) => {
                    setDatePreset(e.target.value);
                    setPage(1);
                  }}
                  className="pl-8 pr-7 py-2 bg-white border border-slate-200 rounded-xl text-xs font-bold text-slate-700 focus:outline-none focus:ring-2 focus:ring-amber-500/30 focus:border-amber-500 cursor-pointer"
                  aria-label="Date filter"
                >
                  {DATE_PRESET_OPTIONS.map((opt) => (
                    <option key={opt.key} value={opt.key}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              {/* Custom Date Range Pickers */}
              {datePreset === "custom" && (
                <div className="flex items-center gap-1.5">
                  <input
                    type="date"
                    value={dateFrom}
                    onChange={(e) => {
                      setDateFrom(e.target.value);
                      setPage(1);
                    }}
                    className="px-2.5 py-1.5 bg-white border border-slate-200 rounded-xl text-xs font-semibold text-slate-700 focus:outline-none focus:ring-2 focus:ring-amber-500/30 focus:border-amber-500"
                    aria-label="From date"
                  />
                  <span className="text-xs font-bold text-slate-400">to</span>
                  <input
                    type="date"
                    value={dateTo}
                    onChange={(e) => {
                      setDateTo(e.target.value);
                      setPage(1);
                    }}
                    className="px-2.5 py-1.5 bg-white border border-slate-200 rounded-xl text-xs font-semibold text-slate-700 focus:outline-none focus:ring-2 focus:ring-amber-500/30 focus:border-amber-500"
                    aria-label="To date"
                  />
                </div>
              )}

              {/* Call Status Select */}
              <div className="relative flex items-center">
                <Filter
                  size={14}
                  className="absolute left-3 text-slate-400 pointer-events-none"
                />
                <select
                  value={status}
                  onChange={(e) => {
                    setStatus(e.target.value);
                    setPage(1);
                  }}
                  className="pl-8 pr-7 py-2 bg-white border border-slate-200 rounded-xl text-xs font-bold text-slate-700 focus:outline-none focus:ring-2 focus:ring-amber-500/30 focus:border-amber-500 cursor-pointer"
                  aria-label="Call status filter"
                >
                  {STATUS_OPTIONS.map((opt) => (
                    <option key={opt.key} value={opt.key}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              {hasActiveFilters && (
                <Button
                  variant="secondary"
                  size="sm"
                  leftIcon={<RotateCcw size={13} />}
                  onClick={handleResetFilters}
                  className="hover:bg-red-50 hover:text-red-600 hover:border-red-200"
                >
                  Reset
                </Button>
              )}
            </div>
          </div>

          {/* Row 2: Channel-Wise Filter Pills & Lead Standing Filter */}
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-2 pt-0.5">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mr-1">
                Channel:
              </span>
              {CHANNEL_FILTER_OPTIONS.map((ch) => {
                const active = channel === ch.key;
                return (
                  <button
                    key={ch.key}
                    type="button"
                    onClick={() => {
                      setChannel(ch.key);
                      setPage(1);
                    }}
                    className={`px-3 py-1 rounded-full text-xs font-bold transition-all cursor-pointer border ${
                      active
                        ? "bg-amber-600 text-white border-amber-600 shadow-xs"
                        : "bg-white text-slate-600 border-slate-200 hover:border-slate-300 hover:bg-slate-100"
                    }`}
                  >
                    {ch.label}
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mr-1">
                Standing:
              </span>
              {STANDING_OPTIONS.map((st) => {
                const active = standing === st.key;
                const activeStyle =
                  st.key === "open"
                    ? "bg-emerald-600 text-white border-emerald-600 shadow-xs"
                    : st.key === "closed"
                      ? "bg-indigo-600 text-white border-indigo-600 shadow-xs"
                      : st.key === "dead"
                        ? "bg-rose-600 text-white border-rose-600 shadow-xs"
                        : "bg-slate-800 text-white border-slate-800 shadow-xs";
                return (
                  <button
                    key={st.key}
                    type="button"
                    onClick={() => {
                      setStanding(st.key);
                      setPage(1);
                    }}
                    className={`px-3 py-1 rounded-full text-xs font-bold transition-all cursor-pointer border ${
                      active
                        ? activeStyle
                        : "bg-white text-slate-600 border-slate-200 hover:border-slate-300 hover:bg-slate-100"
                    }`}
                  >
                    {st.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Bulk Selection Action Bar */}
        {selectedIds.size > 0 && (
          <div className="mb-4 px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 text-xs font-bold text-slate-800">
              <span className="inline-flex items-center justify-center min-w-[24px] h-6 px-2 rounded-full bg-amber-600 text-white text-xs font-black">
                {selectedIds.size}
              </span>
              <span>
                {selectedIds.size === 1 ? "lead selected" : "leads selected"}
              </span>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                Set Standing:
              </span>
              <button
                type="button"
                onClick={() => handleBulkStandingUpdate("open")}
                disabled={isBulkDeleting || isBulkUpdatingStanding}
                className="px-2.5 py-1.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 rounded-xl text-xs font-bold transition-colors cursor-pointer disabled:opacity-50"
              >
                Open
              </button>
              <button
                type="button"
                onClick={() => handleBulkStandingUpdate("closed")}
                disabled={isBulkDeleting || isBulkUpdatingStanding}
                className="px-2.5 py-1.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 rounded-xl text-xs font-bold transition-colors cursor-pointer disabled:opacity-50"
              >
                Closed
              </button>
              <button
                type="button"
                onClick={() => handleBulkStandingUpdate("dead")}
                disabled={isBulkDeleting || isBulkUpdatingStanding}
                className="px-2.5 py-1.5 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 rounded-xl text-xs font-bold transition-colors cursor-pointer disabled:opacity-50"
              >
                Dead
              </button>
              <span className="text-slate-300 mx-0.5">|</span>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setSelectedIds(new Set())}
                disabled={isBulkDeleting || isBulkUpdatingStanding}
              >
                Clear
              </Button>
              <Button
                variant="danger"
                size="sm"
                leftIcon={<Trash2 size={14} />}
                onClick={() => setIsBulkDeleteOpen(true)}
                disabled={isBulkDeleting || isBulkUpdatingStanding}
              >
                Delete ({selectedIds.size})
              </Button>
            </div>
          </div>
        )}

        {/* Leads Table */}
        <div className="relative overflow-x-auto">
          {isLoading && (
            <div className="absolute inset-0 bg-white/60 backdrop-blur-[1px] z-10 flex items-center justify-center rounded-xl">
              <div className="inline-flex items-center gap-2 px-4 py-2 bg-white border border-slate-200 shadow-md rounded-xl text-xs font-bold text-slate-700">
                <Loader2 size={15} className="animate-spin text-amber-600" />
                Loading leads...
              </div>
            </div>
          )}

          <table className="w-full text-left border-separate border-spacing-0">
            <thead className="bg-slate-50 text-slate-500 text-[0.75rem] font-bold uppercase tracking-[0.05em]">
              <tr>
                <th className="w-11 pl-4 pr-2 py-3.5 border-b border-slate-200 rounded-tl-lg">
                  <input
                    ref={selectAllRef}
                    type="checkbox"
                    checked={allOnPageSelected}
                    onChange={toggleSelectAllOnPage}
                    disabled={leads.length === 0}
                    aria-label="Select all leads on this page"
                    className="w-4 h-4 rounded border-slate-300 text-amber-600 focus:ring-amber-500 cursor-pointer accent-amber-600"
                  />
                </th>
                <th className="px-5 py-3.5 border-b border-slate-200">Lead / Author</th>
                <th className="px-5 py-3.5 border-b border-slate-200">Phone Number</th>
                <th className="px-5 py-3.5 border-b border-slate-200">Book / Context</th>
                <th className="px-5 py-3.5 border-b border-slate-200">Source / Batch</th>
                <th className="px-5 py-3.5 border-b border-slate-200">Standing</th>
                <th className="px-5 py-3.5 border-b border-slate-200">Call Status</th>
                <th className="px-5 py-3.5 border-b border-slate-200">Follow-Up</th>
                <th className="px-5 py-3.5 border-b border-slate-200 rounded-tr-lg">Actions</th>
              </tr>
            </thead>
            <tbody className="text-[0.9rem] text-slate-700">
              {leads.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-5 py-6 text-center text-slate-500">
                    {hasActiveFilters ? (
                      <EmptyState
                        title="No leads match your current search or filter criteria."
                        action={
                          <Button
                            variant="secondary"
                            size="sm"
                            leftIcon={<RotateCcw size={13} />}
                            onClick={handleResetFilters}
                            className="bg-amber-50 hover:bg-amber-100 text-amber-800 border-amber-200"
                          >
                            Clear All Filters
                          </Button>
                        }
                      />
                    ) : (
                      <EmptyState
                        title="You don't have any leads in the CRM yet."
                        action={
                          <div className="flex items-center gap-3">
                            <Link
                              href="/leads/create"
                              className="text-indigo-600 hover:underline font-bold text-sm"
                            >
                              Create single lead
                            </Link>
                            <span className="text-slate-300">•</span>
                            <span className="text-slate-500 text-sm">
                              or import an Excel/CSV spreadsheet above
                            </span>
                          </div>
                        }
                      />
                    )}
                  </td>
                </tr>
              ) : (
                leads.map((lead: any, index: number) => {
                  const hasFollowUp =
                    !!lead.preferredCallbackTime ||
                    lead.followUpStatus === "callback_requested" ||
                    lead.followUpStatus === "auto_retry_scheduled";
                  const fullName = getAuthorName(lead, "");
                  const isSelected = selectedIds.has(String(lead._id));

                  return (
                    <tr
                      key={lead._id}
                      className={`transition-colors ${
                        isSelected ? "bg-amber-50/60 hover:bg-amber-50" : "hover:bg-slate-50"
                      }`}
                    >
                      {/* Select Checkbox */}
                      <td
                        className={`w-11 pl-4 pr-2 py-4 border-b border-slate-200 ${
                          index === leads.length - 1 ? "border-none" : ""
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => toggleSelectOne(String(lead._id))}
                          aria-label={`Select ${lead.firstName || "lead"}`}
                          className="w-4 h-4 rounded border-slate-300 text-amber-600 focus:ring-amber-500 cursor-pointer accent-amber-600"
                        />
                      </td>

                      {/* Name, Email & Created Date */}
                      <td
                        className={`px-5 py-4 border-b border-slate-200 ${
                          index === leads.length - 1 ? "border-none" : ""
                        }`}
                      >
                        <div className="flex items-center gap-3">
                          <Avatar
                            name={fullName || "L"}
                            src={lead.profilePic}
                            size="sm"
                          />
                          <div className="min-w-0">
                            <p
                              className="font-bold text-slate-900 leading-snug truncate max-w-[175px]"
                              title={fullName}
                            >
                              {lead.firstName} {lead.lastName}
                            </p>
                            {lead.socialUsername ? (
                              <p className="text-[11px] text-indigo-600 font-semibold truncate max-w-[175px]">
                                @{lead.socialUsername}
                              </p>
                            ) : lead.email ? (
                              <p className="text-xs text-slate-400 font-medium truncate max-w-[175px]">
                                {lead.email}
                              </p>
                            ) : null}
                            {lead.createdAt && (
                              <p className="text-[10px] text-slate-400 font-medium mt-0.5">
                                {formatShortDate(lead.createdAt)}
                              </p>
                            )}
                          </div>
                        </div>
                      </td>

                      {/* Phone */}
                      <td
                        className={`px-5 py-4 border-b border-slate-200 ${
                          index === leads.length - 1 ? "border-none" : ""
                        }`}
                      >
                        <span className="font-mono text-xs font-bold text-slate-700 bg-slate-100 px-2 py-1 rounded-md">
                          {lead.phoneNumber}
                        </span>
                      </td>

                      {/* Book & Context */}
                      <td
                        className={`px-5 py-4 border-b border-slate-200 ${
                          index === leads.length - 1 ? "border-none" : ""
                        }`}
                      >
                        <div className="max-w-[220px]">
                          {lead.bookTopic ? (
                            <div className="flex items-center gap-1.5 text-xs font-bold text-indigo-700 mb-0.5">
                              <BookOpen size={13} className="shrink-0" />
                              <span className="truncate">{lead.bookTopic}</span>
                            </div>
                          ) : null}
                          <p className="text-xs text-slate-500 truncate" title={lead.context || ""}>
                            {lead.context || "No context notes"}
                          </p>
                        </div>
                      </td>

                      {/* Source & Batch Name */}
                      <td
                        className={`px-5 py-4 border-b border-slate-200 ${
                          index === leads.length - 1 ? "border-none" : ""
                        }`}
                      >
                        <div className="flex flex-col items-start gap-1">
                          <ChannelBadge lead={lead} />
                          <PpcOriginBadge origin={lead.ppcOrigin} />
                        </div>
                      </td>

                      {/* Lead Standing */}
                      <td
                        className={`px-5 py-4 border-b border-slate-200 ${
                          index === leads.length - 1 ? "border-none" : ""
                        }`}
                      >
                        <div className="flex flex-col items-start gap-1">
                          <LeadStandingSelector
                            leadId={String(lead._id)}
                            initialStanding={lead.leadStanding}
                            onUpdated={(nextStanding) => {
                              setLeads((prev) =>
                                prev.map((item) =>
                                  String(item._id) === String(lead._id)
                                    ? {
                                        ...item,
                                        leadStanding: nextStanding,
                                        ...(nextStanding !== "open"
                                          ? { stayOpenApprovalRequired: false }
                                          : {}),
                                      }
                                    : item
                                )
                              );
                              if (standing !== "all" && standing !== nextStanding) {
                                fetchLeads();
                              }
                            }}
                          />
                          {lead.stayOpenApprovalRequired &&
                            String(lead.leadStanding || "open").toLowerCase() === "open" && (
                              <Link
                                href={`/leads/${lead._id}`}
                                className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-extrabold bg-amber-100 text-amber-900 border border-amber-300/80 hover:bg-amber-200/70 transition-colors"
                                title={
                                  lead.stayOpenApprovalReason ||
                                  "5+ failed calls without connecting — open lead to approve staying Open or mark Dead"
                                }
                              >
                                Needs Approval
                              </Link>
                            )}
                        </div>
                      </td>

                      {/* Call Status */}
                      <td
                        className={`px-5 py-4 border-b border-slate-200 ${
                          index === leads.length - 1 ? "border-none" : ""
                        }`}
                      >
                        <StatusBadge status={lead.callStatus} />
                      </td>

                      {/* Follow-Up / Callback */}
                      <td
                        className={`px-5 py-4 border-b border-slate-200 ${
                          index === leads.length - 1 ? "border-none" : ""
                        }`}
                      >
                        {hasFollowUp ? (
                          (() => {
                            const cbDisplay = formatCallbackDisplay(lead);
                            return (
                              <div
                                className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-amber-50 text-amber-800 border border-amber-200 rounded-lg text-xs font-bold"
                                title={
                                  cbDisplay.hasSchedule
                                    ? cbDisplay.combinedText
                                    : lead.followUpStatus === "auto_retry_scheduled"
                                      ? "Auto-retry scheduled"
                                      : "Callback requested"
                                }
                              >
                                <Clock size={12} className="text-amber-600 shrink-0" />
                                <span className="truncate max-w-[220px]">
                                  {cbDisplay.hasSchedule
                                    ? cbDisplay.combinedText
                                    : lead.followUpStatus === "auto_retry_scheduled"
                                      ? "3h Auto-Retry"
                                      : "Callback Req"}
                                </span>
                              </div>
                            );
                          })()
                        ) : (
                          <span className="text-xs text-slate-400 font-medium">-</span>
                        )}
                      </td>

                      {/* Actions */}
                      <td
                        className={`px-5 py-4 border-b border-slate-200 ${
                          index === leads.length - 1 ? "border-none" : ""
                        }`}
                      >
                        <div className="flex items-center gap-2">
                          <Link
                            href={`/leads/${lead._id}`}
                            className="inline-flex items-center justify-center px-3.5 py-1.5 bg-white border border-slate-200 text-slate-700 rounded-xl text-xs font-bold hover:bg-slate-50 hover:border-slate-300 transition-colors shadow-sm"
                          >
                            View History
                          </Link>
                          <DeleteLeadButton
                            leadId={lead._id}
                            onDeleted={() => {
                              setSelectedIds((prev) => {
                                if (!prev.has(String(lead._id))) return prev;
                                const next = new Set(prev);
                                next.delete(String(lead._id));
                                return next;
                              });
                              fetchLeads();
                            }}
                          />
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Bar */}
        <PaginationBar
          page={page}
          pageSize={pageSize}
          totalCount={totalCount}
          totalPages={totalPages}
          itemLabel="leads"
          isLoading={isLoading}
          onPageChange={(nextPage) => setPage(nextPage)}
          onPageSizeChange={(nextSize) => {
            setPageSize(nextSize);
            setPage(1);
          }}
        />
      </div>

      <ConfirmModal
        isOpen={isBulkDeleteOpen}
        onClose={() => {
          if (!isBulkDeleting) setIsBulkDeleteOpen(false);
        }}
        onConfirm={handleConfirmBulkDelete}
        title={`Delete ${selectedIds.size} Selected Lead${selectedIds.size === 1 ? "" : "s"}?`}
        message={`Are you sure you want to permanently delete ${selectedIds.size} selected lead${selectedIds.size === 1 ? "" : "s"} and their entire call history? This action cannot be undone.`}
        confirmText={`Delete ${selectedIds.size} Lead${selectedIds.size === 1 ? "" : "s"}`}
        cancelText="Cancel"
        variant="danger"
        isLoading={isBulkDeleting}
      />
    </div>
  );
}

