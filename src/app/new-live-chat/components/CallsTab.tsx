'use client';

import React from 'react';
import { Phone, Calendar, PhoneOutgoing, Trash2 } from 'lucide-react';
import {
  UnifiedCallRow,
  UnifiedDrawerTarget,
  isRealPhone,
  formatDuration,
  formatRelativeDate,
} from './types';

interface CallsTabProps {
  filteredCalls: UnifiedCallRow[];
  selectedCallKeys: Set<string>;
  onToggleSelectAll: () => void;
  onToggleSelectOne: (rowKey: string) => void;
  isDialing: string | null;
  onDialNow: (lead: any) => void;
  onOpenDrawer: (opts: UnifiedDrawerTarget) => void;
  onDeleteSingleCall: (rowKey: string) => void;
}

export default function CallsTab({
  filteredCalls,
  selectedCallKeys,
  onToggleSelectAll,
  onToggleSelectOne,
  isDialing,
  onDialNow,
  onOpenDrawer,
  onDeleteSingleCall,
}: CallsTabProps) {
  return (
    <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="bg-slate-50/80 border-b border-slate-200 text-[11px] font-extrabold text-slate-500 uppercase tracking-wider">
              <th className="py-3.5 px-4 w-10">
                <input
                  type="checkbox"
                  checked={
                    filteredCalls.length > 0 &&
                    filteredCalls.every((r) => selectedCallKeys.has(r.rowKey))
                  }
                  onChange={onToggleSelectAll}
                  className="w-4 h-4 rounded border-slate-300 text-amber-600 focus:ring-amber-500 cursor-pointer"
                  title="Select All Filtered Calls"
                />
              </th>
              <th className="py-3.5 px-4">Author & Phone</th>
              <th className="py-3.5 px-4">Type / Outcome</th>
              <th className="py-3.5 px-4">Call Summary & Audio</th>
              <th className="py-3.5 px-4">Duration / Schedule</th>
              <th className="py-3.5 px-4">Time</th>
              <th className="py-3.5 px-4 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {filteredCalls.length === 0 ? (
              <tr>
                <td colSpan={7} className="py-12 text-center text-slate-400 font-medium">
                  No Live Chat voice calls or scheduled callbacks found.
                </td>
              </tr>
            ) : (
              filteredCalls.map((row) => {
                const isSelected = selectedCallKeys.has(row.rowKey);
                const hasAudio = Boolean(row.conversationId);

                return (
                  <tr
                    key={row.rowKey}
                    onClick={() =>
                      onOpenDrawer({
                        leadId: row.leadId,
                        initialView: 'combined',
                      })
                    }
                    className={`transition-colors cursor-pointer ${
                      isSelected ? 'bg-blue-50/60' : 'hover:bg-slate-50/80'
                    }`}
                  >
                    <td
                      className="py-3.5 px-4"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => onToggleSelectOne(row.rowKey)}
                        className="w-4 h-4 rounded border-slate-300 text-amber-600 focus:ring-amber-500 cursor-pointer"
                      />
                    </td>

                    <td className="py-3.5 px-4">
                      <div className="font-bold text-slate-900">{row.authorName}</div>
                      {isRealPhone(row.phone) && (
                        <div className="text-[11px] font-mono text-slate-500 flex items-center gap-1 mt-0.5">
                          <Phone className="w-3 h-3 text-slate-400" />
                          <span>{row.phone}</span>
                        </div>
                      )}
                      {row.email && (
                        <div className="text-[10px] text-slate-400 truncate max-w-[180px]">
                          {row.email}
                        </div>
                      )}
                    </td>

                    <td className="py-3.5 px-4">
                      <span
                        className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                          row.kind === 'scheduled'
                            ? 'bg-purple-50 text-purple-700 border border-purple-200'
                            : row.status === 'completed'
                              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                              : row.status.includes('fail') || row.status.includes('error')
                                ? 'bg-rose-50 text-rose-700 border border-rose-200'
                                : 'bg-blue-50 text-blue-700 border border-blue-200'
                        }`}
                      >
                        {row.kind === 'scheduled' ? 'Scheduled' : row.status}
                      </span>
                      <div className="text-[11px] font-semibold text-slate-700 mt-1">
                        {row.outcome}
                      </div>
                    </td>

                    <td
                      className="py-3.5 px-4 max-w-md"
                      onClick={(e) => {
                        if (hasAudio) e.stopPropagation();
                      }}
                    >
                      <p className="text-slate-700 line-clamp-2">{row.summary}</p>
                      {hasAudio && (
                        <div className="mt-2">
                          <audio
                            controls
                            preload="none"
                            src={`/api/conversations/${row.conversationId}/audio`}
                            className="h-8 w-64 max-w-full"
                          />
                        </div>
                      )}
                    </td>

                    <td className="py-3.5 px-4 whitespace-nowrap">
                      {row.kind === 'call_log' ? (
                        <div className="font-mono font-bold text-slate-800">
                          {formatDuration(row.durationSecs)}
                        </div>
                      ) : (
                        <div className="text-purple-700 font-semibold flex items-center gap-1">
                          <Calendar className="w-3.5 h-3.5" />
                          <span>{row.scheduledTime}</span>
                        </div>
                      )}
                      {row.attempts > 0 && (
                        <div className="text-[10px] text-slate-400 mt-0.5">
                          Attempt {row.attempts}
                        </div>
                      )}
                    </td>

                    <td className="py-3.5 px-4 text-slate-500 whitespace-nowrap">
                      {formatRelativeDate(row.timestamp)}
                    </td>

                    <td
                      className="py-3.5 px-4 text-right whitespace-nowrap"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="inline-flex items-center gap-1.5">
                        {row.lead && isRealPhone(row.phone) && (
                          <button
                            onClick={() => onDialNow(row.lead)}
                            disabled={isDialing === row.leadId}
                            className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-[11px] flex items-center gap-1 disabled:opacity-50 cursor-pointer"
                            title="Dial Now via ElevenLabs"
                          >
                            <PhoneOutgoing className="w-3 h-3" />
                            <span>{isDialing === row.leadId ? '...' : 'Dial'}</span>
                          </button>
                        )}
                        <button
                          onClick={() =>
                            onOpenDrawer({
                              leadId: row.leadId,
                              initialView: 'combined',
                            })
                          }
                          className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold text-[11px] cursor-pointer"
                        >
                          Chat & Call
                        </button>
                        <button
                          onClick={() => onDeleteSingleCall(row.rowKey)}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                          title={
                            row.kind === 'scheduled'
                              ? 'Cancel & Clear Scheduled Callback'
                              : 'Delete Call Log'
                          }
                        >
                          <Trash2 className="w-4 h-4" />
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
  );
}

