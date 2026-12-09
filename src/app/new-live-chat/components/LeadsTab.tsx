'use client';

import React from 'react';
import Link from 'next/link';
import {
  Phone,
  Mail,
  BookOpen,
  PhoneOutgoing,
  Eye,
  ExternalLink,
  Trash2,
} from 'lucide-react';
import {
  UnifiedDrawerTarget,
  getLeadIdStr,
  isRealPhone,
  formatRelativeDate,
} from './types';
import { formatCallbackDisplay } from '@/lib/callScheduleHelper';

interface LeadsTabProps {
  filteredLeads: any[];
  selectedLeadIds: Set<string>;
  onToggleSelectAll: () => void;
  onToggleSelectOne: (leadId: string) => void;
  chatsByLeadId: Map<string, any[]>;
  callsByLeadId: Map<string, any[]>;
  /** Omitted for brands without AI calls (no dial button). */
  onReviewDial?: (leadId: string) => void;
  onOpenDrawer: (opts: UnifiedDrawerTarget) => void;
  onDeleteSingleLead: (leadId: string) => void;
}

export default function LeadsTab({
  filteredLeads,
  selectedLeadIds,
  onToggleSelectAll,
  onToggleSelectOne,
  chatsByLeadId,
  callsByLeadId,
  onReviewDial,
  onOpenDrawer,
  onDeleteSingleLead,
}: LeadsTabProps) {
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
                    filteredLeads.length > 0 &&
                    filteredLeads.every((l) => selectedLeadIds.has(getLeadIdStr(l)))
                  }
                  onChange={onToggleSelectAll}
                  className="w-4 h-4 rounded border-slate-300 text-amber-600 focus:ring-amber-500 cursor-pointer"
                  title="Select All Filtered Leads"
                />
              </th>
              <th className="py-3.5 px-4">Author & Contact</th>
              <th className="py-3.5 px-4">Manuscript & Context</th>
              <th className="py-3.5 px-4">Chat + Call Activity</th>
              <th className="py-3.5 px-4">Status</th>
              <th className="py-3.5 px-4">Updated</th>
              <th className="py-3.5 px-4 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {filteredLeads.length === 0 ? (
              <tr>
                <td colSpan={7} className="py-12 text-center text-slate-400 font-medium">
                  No Website Live Chat leads match your filter.
                </td>
              </tr>
            ) : (
              filteredLeads.map((lead) => {
                const lid = getLeadIdStr(lead);
                const isSelected = selectedLeadIds.has(lid);
                const name =
                  `${lead.firstName || ''} ${lead.lastName || ''}`.trim() || 'Website Author';
                const phone = isRealPhone(lead.phoneNumber) ? lead.phoneNumber : '';
                const leadChats = chatsByLeadId.get(lid) || [];
                const leadCalls = callsByLeadId.get(lid) || [];

                return (
                  <tr
                    key={lid}
                    onClick={() =>
                      onOpenDrawer({
                        leadId: lid,
                        initialView: 'chat',
                      })
                    }
                    className={`transition-colors cursor-pointer ${
                      isSelected ? 'bg-emerald-50/60' : 'hover:bg-slate-50/80'
                    }`}
                  >
                    <td
                      className="py-3.5 px-4"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => onToggleSelectOne(lid)}
                        className="w-4 h-4 rounded border-slate-300 text-amber-600 focus:ring-amber-500 cursor-pointer"
                      />
                    </td>

                    <td className="py-3.5 px-4">
                      <div className="font-bold text-slate-900">{name}</div>
                      {phone ? (
                        <div className="font-mono text-[11px] text-slate-600 flex items-center gap-1 mt-0.5">
                          <Phone className="w-3 h-3 text-emerald-600" />
                          <span>{phone}</span>
                        </div>
                      ) : (
                        <div className="text-[11px] text-slate-400 italic mt-0.5">
                          Phone not provided
                        </div>
                      )}
                      {lead.email && (
                        <div className="text-[11px] text-slate-500 flex items-center gap-1 mt-0.5">
                          <Mail className="w-3 h-3 text-slate-400" />
                          <span className="truncate max-w-[190px]">{lead.email}</span>
                        </div>
                      )}
                    </td>

                    <td className="py-3.5 px-4 max-w-sm">
                      <div className="font-semibold text-slate-800 flex items-center gap-1.5">
                        <BookOpen className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                        <span className="truncate">{lead.bookTopic || 'Publishing Inquiry'}</span>
                      </div>
                      {lead.writingStage && (
                        <div className="text-[11px] text-slate-500 mt-0.5">
                          Stage: {lead.writingStage}
                        </div>
                      )}
                      {lead.preferredCallbackTime && (
                        <div className="text-[11px] text-purple-700 font-semibold mt-0.5">
                          Callback: {formatCallbackDisplay(lead).combinedText}
                        </div>
                      )}
                    </td>

                    <td className="py-3.5 px-4">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="px-2 py-0.5 rounded-md bg-amber-50 text-amber-800 border border-amber-200 text-[10px] font-bold">
                          {leadChats.length} Chat{leadChats.length === 1 ? '' : 's'}
                        </span>
                        <span className="px-2 py-0.5 rounded-md bg-blue-50 text-blue-800 border border-blue-200 text-[10px] font-bold">
                          {leadCalls.length} Call{leadCalls.length === 1 ? '' : 's'}
                        </span>
                      </div>
                    </td>

                    <td className="py-3.5 px-4">
                      <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase bg-emerald-50 text-emerald-700 border border-emerald-200">
                        {lead.callStatus && lead.callStatus !== 'pending'
                          ? lead.callStatus
                          : lead.status || 'new'}
                      </span>
                    </td>

                    <td className="py-3.5 px-4 text-slate-500 whitespace-nowrap">
                      {formatRelativeDate(lead.updatedAt || lead.createdAt)}
                    </td>

                    <td
                      className="py-3.5 px-4 text-right whitespace-nowrap"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="inline-flex items-center gap-1.5">
                        {phone && onReviewDial && (
                          <button
                            onClick={() => onReviewDial(lid)}
                            className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-[11px] flex items-center gap-1 shadow-xs cursor-pointer"
                            title="Preview Chat Context & Dial Author"
                          >
                            <PhoneOutgoing className="w-3 h-3" />
                            <span>Review & Dial</span>
                          </button>
                        )}
                        <button
                          onClick={() =>
                            onOpenDrawer({
                              leadId: lid,
                              initialView: 'chat',
                            })
                          }
                          className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold text-[11px] flex items-center gap-1 cursor-pointer"
                        >
                          <Eye className="w-3 h-3" />
                          <span>Chat & Call</span>
                        </button>
                        <Link
                          href={`/leads/${lid}`}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-slate-800 hover:bg-slate-100 transition-colors"
                          title="Open Full Lead Profile"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                        </Link>
                        <button
                          onClick={() => onDeleteSingleLead(lid)}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                          title="Delete Lead"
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

