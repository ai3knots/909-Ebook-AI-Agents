'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import {
  Activity,
  CheckCircle2,
  XCircle,
  RefreshCw,
  Send,
  Server,
  KeyRound,
  Cpu,
  Clock,
  AlertTriangle,
  ExternalLink,
  Loader2,
  Network,
  CalendarClock,
  PhoneCall,
} from 'lucide-react';
import toast, { Toaster } from 'react-hot-toast';
import { formatAuthorLocalTime, formatUsEasternTime } from '@/lib/callScheduleHelper';

export interface UpcomingScheduledEvent {
  leadId: string;
  leadLabel: string;
  phoneNumber: string;
  preferredTimezone: string | null;
  scheduleType: 'auto_retry_3h' | 'callback_requested' | 'scheduled_call';
  status: string;
  attemptNumber: number;
  triggerSource: string;
  inngestEventId: string | null;
  scheduleToken: string;
  scheduledFor: string | null;
  requestedTimeText: string | null;
  notes: string | null;
  isOverdue: boolean;
}

export interface InngestHealthReport {
  success: boolean;
  healthy: boolean;
  mode: 'dev_server' | 'cloud';
  checkedAt: string;
  dbConnected: boolean;
  serveEndpoint: {
    reachable: boolean;
    status: number;
    latencyMs: number;
    url: string;
    error: string | null;
    sdkFunctionCount: number;
  };
  devServer: {
    reachable: boolean;
    status: number;
    latencyMs: number;
    url: string;
    error: string | null;
  };
  envConfig: {
    hasEventKey: boolean;
    hasSigningKey: boolean;
    baseUrl: string | null;
    isDev: boolean;
    appId: string;
  };
  functions: Array<{
    id: string;
    name: string;
    trigger: string;
    description: string;
  }>;
  jobSummary: {
    scheduledCount: number;
    dialingCount: number;
    completedCount: number;
    failedCount: number;
  };
  upcomingScheduledEvents?: UpcomingScheduledEvent[];
  recentJobs: Array<{
    leadId: string;
    leadLabel: string;
    scheduleToken: string;
    status: string;
    triggerSource: string;
    inngestEventId: string | null;
    scheduledFor: string | null;
    scheduledAt: string | null;
    completedAt: string | null;
    errorReason: string | null;
  }>;
}

function formatLiveCountdown(isoDate: string | null, nowMs: number): { label: string; isOverdue: boolean } {
  if (!isoDate) return { label: 'Time pending', isOverdue: false };
  const targetMs = new Date(isoDate).getTime();
  if (Number.isNaN(targetMs)) return { label: 'Invalid time', isOverdue: false };
  const diffSec = Math.round((targetMs - nowMs) / 1000);
  const absSec = Math.abs(diffSec);
  const days = Math.floor(absSec / 86400);
  const hours = Math.floor((absSec % 86400) / 3600);
  const mins = Math.floor((absSec % 3600) / 60);
  const secs = absSec % 60;

  const parts: string[] = [];
  if (days > 0) parts.push(`${days}d`);
  if (hours > 0 || days > 0) parts.push(`${hours}h`);
  if (mins > 0 || hours > 0 || days > 0) parts.push(`${mins}m`);
  if (days === 0) parts.push(`${secs}s`);

  if (diffSec < 0) {
    return { label: `Overdue ${parts.join(' ')}`, isOverdue: true };
  }
  return { label: `in ${parts.join(' ')}`, isOverdue: false };
}

export default function InngestHealthClient({
  initialReport,
}: {
  initialReport: InngestHealthReport;
}) {
  const [report, setReport] = useState<InngestHealthReport>(initialReport);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [isRefreshing, setIsRefreshing] = useState(false);

  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  const [isPinging, setIsPinging] = useState(false);
  const [lastPingResult, setLastPingResult] = useState<{
    success: boolean;
    ids?: string[];
    latencyMs: number;
    message?: string;
    error?: string;
    at: string;
  } | null>(null);

  const handleRefresh = async () => {
    setIsRefreshing(true);
    try {
      const res = await fetch('/api/inngest/health', { cache: 'no-store' });
      const data = await res.json();
      if (res.ok && data?.success) {
        setReport(data);
        toast.success(
          data.healthy
            ? 'Inngest health verified: Running & healthy.'
            : 'Inngest status refreshed (check warnings below).'
        );
      } else {
        toast.error(data?.error || 'Failed to refresh Inngest health');
      }
    } catch (err: any) {
      toast.error(err?.message || 'Network error while checking Inngest health');
    } finally {
      setIsRefreshing(false);
    }
  };

  const handleSendTestPing = async () => {
    setIsPinging(true);
    try {
      const res = await fetch('/api/inngest/health', { method: 'POST' });
      const data = await res.json();
      setLastPingResult({
        success: Boolean(res.ok && data?.success),
        ids: data?.ids,
        latencyMs: data?.latencyMs ?? 0,
        message: data?.message,
        error: data?.error,
        at: new Date().toLocaleTimeString(),
      });
      if (res.ok && data?.success) {
        toast.success(`Test event accepted (${data.latencyMs}ms)!`);
      } else {
        toast.error(data?.error || 'Failed to send test event to Inngest');
      }
    } catch (err: any) {
      const errMsg = err?.message || 'Failed to reach Inngest event API';
      setLastPingResult({
        success: false,
        latencyMs: 0,
        error: errMsg,
        at: new Date().toLocaleTimeString(),
      });
      toast.error(errMsg);
    } finally {
      setIsPinging(false);
    }
  };

  return (
    <div className="max-w-6xl mx-auto space-y-6 pb-12">
      <Toaster position="top-right" />

      {/* Header + Primary Health Status */}
      <div className="bg-white rounded-2xl border border-slate-200/90 p-5 sm:p-6 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-start sm:items-center gap-4">
          <div
            className={`w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 border ${
              report.healthy
                ? 'bg-emerald-50 border-emerald-200 text-emerald-600'
                : 'bg-rose-50 border-rose-200 text-rose-600'
            }`}
          >
            <Network className="w-6 h-6" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight">
                Inngest Queue & Health Monitor
              </h1>
              {report.healthy ? (
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200 text-xs font-extrabold">
                  <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                  HEALTHY & RUNNING
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-rose-100 text-rose-800 border border-rose-200 text-xs font-extrabold">
                  <AlertTriangle className="w-3.5 h-3.5" />
                  {report.mode === 'dev_server' ? 'DEV SERVER OFFLINE / DEGRADED' : 'MISCONFIGURED'}
                </span>
              )}
            </div>
            <p className="text-xs sm:text-sm text-slate-500 font-medium mt-1">
              Live diagnostics for background outbound calls, scheduled callbacks, and follow-up cron workers. Last checked:{' '}
              <span className="font-mono text-slate-700">
                {new Date(report.checkedAt).toLocaleString()}
              </span>
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={handleRefresh}
            disabled={isRefreshing}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-200 text-xs font-bold transition-colors cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
            <span>{isRefreshing ? 'Checking...' : 'Refresh Status'}</span>
          </button>
          <button
            type="button"
            onClick={handleSendTestPing}
            disabled={isPinging}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-amber-500 via-amber-600 to-orange-600 hover:opacity-95 text-white text-xs font-bold shadow-sm transition-all cursor-pointer disabled:opacity-50"
          >
            {isPinging ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
            <span>{isPinging ? 'Sending Ping...' : 'Send Test Event Ping'}</span>
          </button>
        </div>
      </div>

      {/* Test Event Result Banner */}
      {lastPingResult && (
        <div
          className={`rounded-2xl border p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
            lastPingResult.success
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-rose-50 border-rose-200 text-rose-900'
          }`}
        >
          <div className="flex items-start gap-2.5">
            {lastPingResult.success ? (
              <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
            ) : (
              <XCircle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
            )}
            <div className="text-xs space-y-0.5">
              <p className="font-extrabold">
                {lastPingResult.success
                  ? `Test event dispatched successfully in ${lastPingResult.latencyMs}ms (${lastPingResult.at})`
                  : `Test event dispatch failed (${lastPingResult.at})`}
              </p>
              <p className="font-mono text-[11px] opacity-85">
                {lastPingResult.success
                  ? `Event IDs: ${lastPingResult.ids?.length ? lastPingResult.ids.join(', ') : 'accepted'}`
                  : lastPingResult.error}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setLastPingResult(null)}
            className="text-xs font-bold underline self-end sm:self-center cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* 3 Diagnostics Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {/* Card 1: /api/inngest App Serve Endpoint */}
        <div className="bg-white rounded-2xl border border-slate-200/90 p-5 shadow-xs space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500 uppercase tracking-wider flex items-center gap-1.5">
              <Server className="w-4 h-4 text-indigo-600" />
              App Serve Endpoint
            </span>
            {report.serveEndpoint.reachable ? (
              <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[11px] font-bold">
                UP ({report.serveEndpoint.latencyMs}ms)
              </span>
            ) : (
              <span className="px-2 py-0.5 rounded-full bg-rose-50 text-rose-700 border border-rose-200 text-[11px] font-bold">
                ERROR
              </span>
            )}
          </div>
          <div className="space-y-1 text-xs text-slate-600">
            <p>
              Route: <code className="bg-slate-100 px-1.5 py-0.5 rounded font-mono text-slate-800">{report.serveEndpoint.url}</code>
            </p>
            <p>
              HTTP Status: <span className="font-bold text-slate-900">{report.serveEndpoint.status || 'N/A'}</span> • SDK Functions:{' '}
              <span className="font-bold text-slate-900">{report.serveEndpoint.sdkFunctionCount}</span>
            </p>
            {report.serveEndpoint.error && (
              <p className="text-rose-600 font-semibold">{report.serveEndpoint.error}</p>
            )}
          </div>
        </div>

        {/* Card 2: Inngest Runner Mode */}
        <div className="bg-white rounded-2xl border border-slate-200/90 p-5 shadow-xs space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500 uppercase tracking-wider flex items-center gap-1.5">
              <Activity className="w-4 h-4 text-amber-600" />
              {report.mode === 'cloud' ? 'Inngest Cloud Runner' : 'Local Inngest Dev Server'}
            </span>
            {report.mode === 'cloud' ? (
              <span
                className={`px-2 py-0.5 rounded-full text-[11px] font-bold border ${
                  report.envConfig.hasEventKey && report.envConfig.hasSigningKey
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                    : 'bg-rose-50 text-rose-700 border-rose-200'
                }`}
              >
                {report.envConfig.hasEventKey && report.envConfig.hasSigningKey ? 'CLOUD KEYS READY' : 'MISSING KEYS'}
              </span>
            ) : report.devServer.reachable ? (
              <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[11px] font-bold">
                CONNECTED ({report.devServer.latencyMs}ms)
              </span>
            ) : (
              <span className="px-2 py-0.5 rounded-full bg-rose-50 text-rose-700 border border-rose-200 text-[11px] font-bold">
                NOT RUNNING
              </span>
            )}
          </div>
          <div className="space-y-1 text-xs text-slate-600">
            <p>
              Mode: <span className="font-bold text-slate-900 uppercase">{report.mode.replace('_', ' ')}</span>
            </p>
            {report.mode === 'dev_server' ? (
              <>
                <p>
                  Dev Server URL: <code className="bg-slate-100 px-1.5 py-0.5 rounded font-mono text-slate-800">{report.devServer.url}</code>
                </p>
                {!report.devServer.reachable && (
                  <p className="text-[11px] text-rose-600 font-medium">
                    {report.devServer.error || 'Start with npx inngest-cli@latest dev or configure Cloud keys.'}
                  </p>
                )}
              </>
            ) : (
              <p>App ID: <code className="bg-slate-100 px-1.5 py-0.5 rounded font-mono text-slate-800">{report.envConfig.appId}</code></p>
            )}
          </div>
        </div>

        {/* Card 3: Environment Keys & MongoDB */}
        <div className="bg-white rounded-2xl border border-slate-200/90 p-5 shadow-xs space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500 uppercase tracking-wider flex items-center gap-1.5">
              <KeyRound className="w-4 h-4 text-emerald-600" />
              Environment & Keys
            </span>
            <span
              className={`px-2 py-0.5 rounded-full text-[11px] font-bold border ${
                report.dbConnected
                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                  : 'bg-rose-50 text-rose-700 border-rose-200'
              }`}
            >
              {report.dbConnected ? 'DB CONNECTED' : 'DB ERROR'}
            </span>
          </div>
          <div className="space-y-1.5 text-xs">
            <div className="flex items-center justify-between">
              <span className="text-slate-600 font-mono text-[11px]">INNGEST_EVENT_KEY</span>
              <span className={`font-bold ${report.envConfig.hasEventKey ? 'text-emerald-700' : 'text-amber-700'}`}>
                {report.envConfig.hasEventKey ? 'Configured' : 'Not set'}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-600 font-mono text-[11px]">INNGEST_SIGNING_KEY</span>
              <span className={`font-bold ${report.envConfig.hasSigningKey ? 'text-emerald-700' : 'text-amber-700'}`}>
                {report.envConfig.hasSigningKey ? 'Configured' : 'Not set'}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-600 font-mono text-[11px]">INNGEST_BASE_URL</span>
              <span className="font-mono text-[11px] text-slate-800 truncate max-w-[160px]">
                {report.envConfig.baseUrl || '(default)'}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Registered Inngest Functions */}
      <div className="bg-white rounded-2xl border border-slate-200/90 p-5 sm:p-6 shadow-xs space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
            <Cpu className="w-4 h-4 text-amber-600" />
            Registered Inngest Functions ({report.functions.length})
          </h2>
          <Link
            href="/follow-ups"
            className="text-xs font-bold text-amber-700 hover:underline inline-flex items-center gap-1"
          >
            View Follow-ups <ExternalLink className="w-3 h-3" />
          </Link>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {report.functions.map((fn) => (
            <div
              key={fn.id}
              className="p-4 rounded-xl bg-slate-50 border border-slate-200/80 space-y-1.5"
            >
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-extrabold text-slate-900">{fn.name}</p>
                <span className="px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-200 text-[10px] font-mono font-bold">
                  ACTIVE
                </span>
              </div>
              <p className="text-[11px] font-mono text-amber-700">{fn.trigger}</p>
              <p className="text-[11px] text-slate-600 leading-relaxed">{fn.description}</p>
            </div>
          ))}
        </div>
      </div>

      {/* Upcoming / Future Scheduled Events (Live Queue) */}
      {(() => {
        const upcoming = report.upcomingScheduledEvents || [];
        const overdueCount = upcoming.filter((e) =>
          e.scheduledFor ? new Date(e.scheduledFor).getTime() < nowMs : e.isOverdue
        ).length;
        const futureCount = upcoming.length - overdueCount;

        return (
          <div className="bg-white rounded-2xl border border-slate-200/90 p-5 sm:p-6 shadow-xs space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
                  <CalendarClock className="w-4 h-4 text-amber-600" />
                  Upcoming Scheduled Events (Live Queue)
                </h2>
                <p className="text-[11px] text-slate-500 font-medium mt-0.5">
                  Queued future callbacks and +3h auto-retry calls waiting to fire (sorted soonest first).
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold">
                <span className="px-2.5 py-1 rounded-lg bg-indigo-50 text-indigo-800 border border-indigo-200">
                  Upcoming: {futureCount}
                </span>
                {overdueCount > 0 && (
                  <span className="px-2.5 py-1 rounded-lg bg-rose-50 text-rose-700 border border-rose-200">
                    Overdue / Sweeping: {overdueCount}
                  </span>
                )}
              </div>
            </div>

            {upcoming.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-500 bg-slate-50 rounded-xl border border-slate-200">
                No future calls or +3h auto-retries are currently queued.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 text-slate-500 uppercase text-[10px] tracking-wider">
                      <th className="py-2.5 pr-4">Lead / Phone</th>
                      <th className="py-2.5 pr-4">Event Type</th>
                      <th className="py-2.5 pr-4">Scheduled For (Local & EST)</th>
                      <th className="py-2.5 pr-4">Countdown</th>
                      <th className="py-2.5 pr-4">Trigger / Event ID</th>
                      <th className="py-2.5">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {upcoming.map((evt) => {
                      const targetDate = evt.scheduledFor ? new Date(evt.scheduledFor) : null;
                      const estTime = formatUsEasternTime(targetDate);
                      const localTime = formatAuthorLocalTime(
                        targetDate,
                        evt.phoneNumber,
                        evt.preferredTimezone || undefined,
                        evt.notes || undefined
                      );
                      const countdown = formatLiveCountdown(evt.scheduledFor, nowMs);

                      return (
                        <tr key={`${evt.leadId}_${evt.scheduleToken}`} className="hover:bg-slate-50/70">
                          <td className="py-3 pr-4">
                            <Link
                              href={`/leads/${evt.leadId}`}
                              className="font-bold text-slate-900 hover:text-amber-700 hover:underline block"
                            >
                              {evt.leadLabel}
                            </Link>
                            <span className="font-mono text-[11px] text-slate-500 flex items-center gap-1 mt-0.5">
                              <PhoneCall className="w-3 h-3 text-slate-400" />
                              {evt.phoneNumber || '—'}
                            </span>
                          </td>

                          <td className="py-3 pr-4">
                            {evt.scheduleType === 'auto_retry_3h' ? (
                              <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-amber-50 text-amber-800 border border-amber-200">
                                3h Auto-Retry{evt.attemptNumber > 0 ? ` (#${evt.attemptNumber}/3)` : ''}
                              </span>
                            ) : evt.scheduleType === 'callback_requested' ? (
                              <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-indigo-50 text-indigo-700 border border-indigo-200">
                                Author Callback
                              </span>
                            ) : (
                              <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-slate-100 text-slate-700 border border-slate-200">
                                Scheduled Call
                              </span>
                            )}
                          </td>

                          <td className="py-3 pr-4">
                            <p className="font-bold text-slate-800">
                              {localTime || evt.requestedTimeText || estTime}
                            </p>
                            {localTime && estTime && localTime !== estTime && (
                              <p className="text-[11px] text-slate-500 mt-0.5">{estTime}</p>
                            )}
                          </td>

                          <td className="py-3 pr-4">
                            <span
                              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg font-mono text-[11px] font-bold border ${
                                countdown.isOverdue
                                  ? 'bg-rose-50 text-rose-700 border-rose-200'
                                  : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              }`}
                            >
                              <Clock className="w-3 h-3" />
                              {countdown.label}
                            </span>
                          </td>

                          <td className="py-3 pr-4">
                            <p className="text-slate-700 font-semibold">{evt.triggerSource}</p>
                            <p className="font-mono text-[10px] text-slate-400">
                              {evt.inngestEventId ? `evt: ${evt.inngestEventId.slice(0, 14)}…` : `tok: ${evt.scheduleToken.slice(0, 16)}…`}
                            </p>
                          </td>

                          <td className="py-3">
                            <Link
                              href={`/leads/${evt.leadId}`}
                              className="inline-flex items-center gap-1 px-2.5 py-1 bg-white border border-slate-200 hover:bg-slate-50 hover:border-slate-300 rounded-lg text-[11px] font-bold text-slate-700 transition-colors"
                            >
                              Open Lead
                            </Link>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        );
      })()}

      {/* Recent Scheduled / Background Jobs */}
      <div className="bg-white rounded-2xl border border-slate-200/90 p-5 sm:p-6 shadow-xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h2 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
            <Clock className="w-4 h-4 text-indigo-600" />
            Recent Inngest Call & Follow-Up Executions
          </h2>
          <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold">
            <span className="px-2.5 py-1 rounded-lg bg-amber-50 text-amber-800 border border-amber-200">
              Scheduled: {report.jobSummary.scheduledCount}
            </span>
            <span className="px-2.5 py-1 rounded-lg bg-indigo-50 text-indigo-800 border border-indigo-200">
              Dialing: {report.jobSummary.dialingCount}
            </span>
            <span className="px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-800 border border-emerald-200">
              Completed: {report.jobSummary.completedCount}
            </span>
            <span className="px-2.5 py-1 rounded-lg bg-rose-50 text-rose-800 border border-rose-200">
              Failed: {report.jobSummary.failedCount}
            </span>
          </div>
        </div>

        {report.recentJobs.length === 0 ? (
          <div className="py-8 text-center text-xs text-slate-500 bg-slate-50 rounded-xl border border-slate-200">
            No scheduled Inngest follow-up jobs recorded yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 uppercase text-[10px] tracking-wider">
                  <th className="py-2.5 pr-4">Lead</th>
                  <th className="py-2.5 pr-4">Status</th>
                  <th className="py-2.5 pr-4">Trigger</th>
                  <th className="py-2.5 pr-4">Event ID</th>
                  <th className="py-2.5 pr-4">Scheduled For</th>
                  <th className="py-2.5">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {report.recentJobs.map((job, idx) => (
                  <tr key={`${job.scheduleToken || idx}`} className="hover:bg-slate-50/70">
                    <td className="py-2.5 pr-4 font-bold text-slate-900">
                      <Link href={`/leads/${job.leadId}`} className="hover:text-amber-700 hover:underline">
                        {job.leadLabel}
                      </Link>
                    </td>
                    <td className="py-2.5 pr-4">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                          job.status === 'completed'
                            ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                            : job.status === 'failed'
                              ? 'bg-rose-50 text-rose-700 border border-rose-200'
                              : 'bg-amber-50 text-amber-800 border border-amber-200'
                        }`}
                      >
                        {job.status}
                      </span>
                    </td>
                    <td className="py-2.5 pr-4 text-slate-600">{job.triggerSource}</td>
                    <td className="py-2.5 pr-4 font-mono text-[11px] text-slate-500">
                      {job.inngestEventId ? `${job.inngestEventId.slice(0, 14)}…` : '—'}
                    </td>
                    <td className="py-2.5 pr-4 text-slate-600">
                      {job.scheduledFor || (job.scheduledAt ? new Date(job.scheduledAt).toLocaleString() : '—')}
                    </td>
                    <td className="py-2.5 text-slate-500 max-w-xs truncate">
                      {job.errorReason || (job.completedAt ? `Done ${new Date(job.completedAt).toLocaleTimeString()}` : 'Pending')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

