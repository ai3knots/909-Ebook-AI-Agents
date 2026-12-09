'use client';

import React from 'react';
import Link from 'next/link';
import toast from 'react-hot-toast';
import {
  Clock,
  Calendar,
  Phone,
  Copy,
  Mail,
  MessageCircle,
  Volume2,
  Users,
  Sparkles,
  BookOpen,
  PhoneOutgoing,
  Loader2,
  Eye,
  X,
  CheckCircle2,
} from 'lucide-react';
import CountryFlag from './CountryFlag';
import {
  ScheduledCallRow,
  UnifiedDrawerTarget,
  getLiveCountdown,
} from './types';

interface ScheduledCallsTabProps {
  filteredScheduled: ScheduledCallRow[];
  selectedScheduledKeys: Set<string>;
  onToggleSelectAll: () => void;
  onToggleSelectOne: (rowKey: string) => void;
  now: number;
  currentPktTimeStr: string;
  isDialing: string | null;
  onDialNow: (lead: any) => void;
  onOpenDrawer: (opts: UnifiedDrawerTarget) => void;
  onCancelSingleSchedule: (leadId: string, authorName: string) => void;
}

export default function ScheduledCallsTab({
  filteredScheduled,
  selectedScheduledKeys,
  onToggleSelectAll,
  onToggleSelectOne,
  now,
  currentPktTimeStr,
  isDialing,
  onDialNow,
  onOpenDrawer,
  onCancelSingleSchedule,
}: ScheduledCallsTabProps) {
  return (
    <div className="space-y-4">
      {/* Live Operational Banner with US Eastern Time Digital Clock */}
      <div className="bg-gradient-to-r from-slate-900 via-purple-950 to-slate-900 text-white rounded-2xl p-4 sm:p-5 shadow-sm border border-purple-500/20 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="w-12 h-12 rounded-2xl bg-purple-500/20 border border-purple-400/30 flex items-center justify-center text-purple-300 shrink-0 shadow-inner">
            <Clock className="w-6 h-6 animate-pulse" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-base sm:text-lg font-black tracking-tight text-white">
                Live Scheduled Calls & Retries
              </h2>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-emerald-500/20 text-emerald-300 border border-emerald-400/30 flex items-center gap-1.5">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-ping" />
                Live Sync
              </span>
            </div>
            <p className="text-xs text-purple-200/80 font-medium mt-0.5">
              Real-time countdown timer & exact callback schedule in US Eastern Time (EST).
            </p>
          </div>
        </div>

        {/* US Eastern Time Live Clock Pill + Completed Follow-ups link */}
        <div className="flex flex-wrap items-center gap-2.5 self-start md:self-auto">
          <Link
            href="/follow-ups?tab=completed"
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/10 hover:bg-white/20 border border-white/20 text-xs font-bold text-white transition-colors"
          >
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-300" />
            <span>Completed Follow-ups</span>
          </Link>
          <div className="bg-slate-950/70 border border-purple-500/30 rounded-xl px-4 py-2.5 flex items-center gap-3 shadow-inner">
            <div className="text-2xl">🇺🇸</div>
            <div>
              <div className="text-[10px] font-bold uppercase tracking-wider text-purple-300 flex items-center gap-1">
                <span>US Eastern Time (EST)</span>
              </div>
              <div className="text-sm sm:text-base font-black text-white font-mono tracking-tight">
                {currentPktTimeStr}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Scheduled Calls Table */}
      <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50/80 border-b border-slate-200 text-[11px] font-extrabold text-slate-500 uppercase tracking-wider">
                <th className="py-3.5 px-4 w-10">
                  <input
                    type="checkbox"
                    checked={
                      filteredScheduled.length > 0 &&
                      filteredScheduled.every((r) => selectedScheduledKeys.has(r.rowKey))
                    }
                    onChange={onToggleSelectAll}
                    className="w-4 h-4 rounded border-slate-300 text-purple-600 focus:ring-purple-500 cursor-pointer"
                    title="Select All Filtered Scheduled Calls"
                  />
                </th>
                <th className="py-3.5 px-4">Author & Contact</th>
                <th className="py-3.5 px-4">Exact Scheduled Time (US EST)</th>
                <th className="py-3.5 px-4">Time Left (Live Countdown)</th>
                <th className="py-3.5 px-4">Type & Manuscript Context</th>
                <th className="py-3.5 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredScheduled.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-16 text-center text-slate-400">
                    <div className="w-12 h-12 rounded-2xl bg-slate-100 text-slate-400 mx-auto flex items-center justify-center mb-3">
                      <Calendar className="w-6 h-6" />
                    </div>
                    <div className="text-sm font-bold text-slate-700">No scheduled calls found</div>
                    <div className="text-xs text-slate-400 mt-1 max-w-sm mx-auto">
                      When visitors request a delayed callback (e.g. &ldquo;call me in 5
                      minutes&rdquo;, &ldquo;tomorrow 10 AM&rdquo;) or a voicemail retry is queued,
                      it will tick down live here.
                    </div>
                  </td>
                </tr>
              ) : (
                filteredScheduled.map((row) => {
                  const isSelected = selectedScheduledKeys.has(row.rowKey);
                  const timeLeft = getLiveCountdown(row.targetDate, now);

                  return (
                    <tr
                      key={row.rowKey}
                      className={`transition-colors hover:bg-slate-50/80 ${
                        isSelected ? 'bg-purple-50/40' : ''
                      }`}
                    >
                      <td className="py-4 px-4 align-top" onClick={(e) => e.stopPropagation()}>
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => onToggleSelectOne(row.rowKey)}
                          className="w-4 h-4 rounded border-slate-300 text-purple-600 focus:ring-purple-500 cursor-pointer"
                        />
                      </td>

                      {/* Author & Contact */}
                      <td className="py-4 px-4 align-top">
                        <div className="flex items-start gap-3">
                          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-purple-500 to-indigo-600 text-white font-extrabold flex items-center justify-center text-xs shrink-0 shadow-xs">
                            {row.authorName.charAt(0).toUpperCase() || 'A'}
                          </div>
                          <div className="space-y-1">
                            <div className="font-extrabold text-slate-900 text-sm flex items-center gap-1.5">
                              <span>{row.authorName}</span>
                            </div>

                            {row.phone && (
                              <div className="flex items-center gap-1.5 text-slate-700 font-semibold font-mono text-xs">
                                <Phone className="w-3 h-3 text-purple-600 shrink-0" />
                                <a
                                  href={`tel:${row.phone}`}
                                  className="hover:text-purple-600 hover:underline"
                                >
                                  {row.phone}
                                </a>
                                <button
                                  onClick={() => {
                                    navigator.clipboard.writeText(row.phone);
                                    toast.success(`Copied ${row.phone}`);
                                  }}
                                  className="text-slate-400 hover:text-slate-600 cursor-pointer"
                                  title="Copy phone"
                                >
                                  <Copy className="w-3 h-3" />
                                </button>
                              </div>
                            )}

                            {row.email && (
                              <div className="flex items-center gap-1 text-[11px] text-slate-500">
                                <Mail className="w-3 h-3 shrink-0" />
                                <span className="truncate max-w-[180px]">{row.email}</span>
                              </div>
                            )}

                            {/* Country / IP / Linked Chat */}
                            <div className="flex flex-wrap items-center gap-1 pt-0.5">
                              {row.country && (
                                <span className="inline-flex items-center gap-1.5 px-1.5 py-0.5 rounded text-[10px] font-bold bg-slate-100 text-slate-700">
                                  <CountryFlag
                                    countryCode={row.countryCode || row.country}
                                    countryName={row.country}
                                  />
                                  <span>
                                    {row.city ? `${row.city}, ` : ''}
                                    {row.country}
                                  </span>
                                </span>
                              )}
                              {row.linkedChat && (
                                <button
                                  onClick={() =>
                                    onOpenDrawer({
                                      chatId: row.linkedChat._id,
                                      leadId: row.leadId,
                                      initialView: 'chat',
                                    })
                                  }
                                  className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold bg-amber-50 text-amber-700 border border-amber-200 hover:bg-amber-100 cursor-pointer"
                                  title="Open chat history"
                                >
                                  <MessageCircle className="w-2.5 h-2.5" />
                                  <span>Chat Session</span>
                                </button>
                              )}
                            </div>
                          </div>
                        </div>
                      </td>

                      {/* Exact Scheduled Time (US EST) */}
                      <td className="py-4 px-4 align-top">
                        <div className="space-y-1.5">
                          <div className="flex items-center gap-2">
                            <span className="text-lg">🇺🇸</span>
                            <div>
                              <div className="text-sm font-black text-slate-900 leading-tight">
                                {row.pktTime || row.pktFull}
                              </div>
                              <div className="text-[11px] font-bold text-purple-700">
                                {row.pktDate || 'Scheduled Day'}
                              </div>
                            </div>
                          </div>

                          {row.clientTime && (
                            <div className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-50 border border-amber-200 text-[11px] font-extrabold text-amber-800">
                              <span>🕒 Client Local: {row.clientTime}</span>
                            </div>
                          )}

                          {row.originalAsk && (
                            <div className="text-[10px] text-slate-500 font-medium">
                              <span className="font-bold text-slate-400 uppercase text-[9px] mr-1">
                                Client asked:
                              </span>
                              <span className="bg-slate-100 text-slate-700 px-1.5 py-0.5 rounded font-mono border border-slate-200">
                                &ldquo;{row.originalAsk}&rdquo;
                              </span>
                            </div>
                          )}
                        </div>
                      </td>

                      {/* Live Countdown */}
                      <td className="py-4 px-4 align-top">
                        <div className="space-y-2">
                          <div
                            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-black border transition-all ${timeLeft.badgeClass}`}
                          >
                            <Clock
                              className={`w-3.5 h-3.5 ${timeLeft.isUrgent ? 'animate-spin' : ''}`}
                            />
                            <span className="font-mono">{timeLeft.text}</span>
                          </div>

                          <div>
                            {row.status === 'voicemail_retry' ||
                            (row.scheduleToken || '').startsWith('vm_retry') ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-orange-50 text-orange-700 border border-orange-200">
                                <Volume2 className="w-3 h-3" />
                                <span>Voicemail Auto-Retry</span>
                              </span>
                            ) : row.status === 'human_scheduled' || row.callType === 'manual' ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-blue-50 text-blue-700 border border-blue-200">
                                <Users className="w-3 h-3" />
                                <span>Consultant Callback</span>
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-purple-50 text-purple-700 border border-purple-200">
                                <Sparkles className="w-3 h-3" />
                                <span>Inngest Automated Dialer</span>
                              </span>
                            )}
                          </div>
                        </div>
                      </td>

                      {/* Type & Manuscript Context */}
                      <td className="py-4 px-4 align-top">
                        <div className="space-y-1 max-w-xs">
                          {row.bookTopic && (
                            <div className="font-bold text-slate-800 flex items-center gap-1 text-xs">
                              <BookOpen className="w-3 h-3 text-amber-500 shrink-0" />
                              <span className="truncate">{row.bookTopic}</span>
                            </div>
                          )}
                          {row.writingStage && (
                            <div className="text-[11px] text-slate-500">
                              Stage:{' '}
                              <span className="font-medium text-slate-700">{row.writingStage}</span>
                            </div>
                          )}
                          {row.context && (
                            <p className="text-[11px] text-slate-600 line-clamp-2 italic font-sans">
                              {row.context.replace(/^(System Note:|Chat Context:)\s*/i, '')}
                            </p>
                          )}
                          {row.scheduleToken && (
                            <div
                              className="text-[10px] font-mono text-slate-400 truncate max-w-[180px]"
                              title={row.scheduleToken}
                            >
                              token: {row.scheduleToken}
                            </div>
                          )}
                        </div>
                      </td>

                      {/* Actions */}
                      <td
                        className="py-4 px-4 align-top text-right"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="flex items-center justify-end gap-1.5 flex-wrap">
                          <button
                            onClick={() => onDialNow(row.lead)}
                            disabled={isDialing === row.leadId}
                            className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-[11px] flex items-center gap-1 shadow-xs transition-colors cursor-pointer disabled:opacity-50"
                            title="Trigger ElevenLabs Outbound Call Immediately"
                          >
                            {isDialing === row.leadId ? (
                              <Loader2 className="w-3 h-3 animate-spin" />
                            ) : (
                              <PhoneOutgoing className="w-3 h-3" />
                            )}
                            <span>Dial Now</span>
                          </button>

                          <button
                            onClick={() =>
                              onOpenDrawer({
                                leadId: row.leadId,
                                chatId: row.linkedChat?._id,
                                initialView: row.linkedChat ? 'chat' : 'combined',
                              })
                            }
                            className="px-2 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-[11px] flex items-center gap-1 transition-colors cursor-pointer"
                            title="View Lead and Chat conversation"
                          >
                            <Eye className="w-3 h-3" />
                            <span>View</span>
                          </button>

                          <button
                            onClick={() => onCancelSingleSchedule(row.leadId, row.authorName)}
                            className="px-2 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 font-bold text-[11px] flex items-center gap-1 transition-colors cursor-pointer"
                            title="Cancel scheduled callback & remove from Inngest"
                          >
                            <X className="w-3 h-3" />
                            <span>Cancel</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

