"use client";

import React, { useState, useEffect } from "react";
import toast from "react-hot-toast";
import { Link2, RefreshCw } from "lucide-react";
import {
  searchLeadsForEmailAction,
  linkEmailToLeadAction,
} from "@/actions/emailCenter.actions";
import { Button, EmptyState, Modal, SearchInput } from "@/components/ui";
import { getAuthorName } from "@/lib/shared";

interface Props {
  emailId: string;
  emailSubject: string;
  senderAddress: string;
  onClose: () => void;
  onLinked: () => void;
}

export default function LinkEmailToLeadModal({
  emailId,
  emailSubject,
  senderAddress,
  onClose,
  onLinked,
}: Props) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [linking, setLinking] = useState(false);

  useEffect(() => {
    // Initial search
    searchLeadsForEmailAction("").then((res) => {
      if (res.success && res.leads) setResults(res.leads);
    });
  }, []);

  const handleSearch = (q: string) => {
    setQuery(q);
    setLoading(true);
    searchLeadsForEmailAction(q)
      .then((res) => {
        if (res.success && res.leads) setResults(res.leads);
      })
      .finally(() => setLoading(false));
  };

  const handleSelectLead = async (leadId: string, authorName: string) => {
    setLinking(true);
    try {
      const res = await linkEmailToLeadAction(emailId, leadId);
      if (res.success) {
        toast.success(`Thread successfully linked to ${authorName}!`);
        onLinked();
        onClose();
      } else {
        toast.error(res.error || "Failed to link email");
      }
    } catch (e: any) {
      toast.error(e.message || "Failed to link email");
    } finally {
      setLinking(false);
    }
  };

  return (
    <Modal
      isOpen
      onClose={onClose}
      preventClose={linking}
      size="md"
      headerVariant="light"
      icon={<Link2 size={16} />}
      title="Link Email Thread to Lead"
      subtitle={`${senderAddress} • ${emailSubject}`}
      bodyClassName="flex flex-col overflow-hidden p-0"
    >
      {/* Search */}
      <div className="p-4 border-b border-slate-100 shrink-0 flex items-center gap-2">
        <SearchInput
          value={query}
          onChange={handleSearch}
          placeholder="Search author by name, email, or book topic..."
          ariaLabel="Search leads to link"
        />
        {loading && <RefreshCw size={13} className="text-slate-400 animate-spin shrink-0" />}
      </div>

      {/* Results List */}
      <div className="flex-1 overflow-y-auto divide-y divide-slate-100 p-2">
        {results.length === 0 ? (
          <EmptyState title="No matching leads found" className="py-8" />
        ) : (
          results.map((l) => {
            const name = getAuthorName(l);
            return (
              <div
                key={l._id}
                onClick={() => !linking && handleSelectLead(l._id, name)}
                className="p-3 hover:bg-amber-50/50 rounded-xl cursor-pointer transition-colors flex items-center justify-between gap-3 text-xs"
              >
                <div>
                  <div className="font-extrabold text-slate-900">{name}</div>
                  <div className="text-[11px] text-slate-500 flex items-center gap-2 mt-0.5">
                    {l.email && <span className="font-mono">{l.email}</span>}
                    {l.phoneNumber && <span>&bull; {l.phoneNumber}</span>}
                  </div>
                  {l.bookTopic && (
                    <div className="text-[10px] text-slate-400 mt-0.5">
                      Book: {l.bookTopic}
                    </div>
                  )}
                </div>

                <Button
                  variant="secondary"
                  size="xs"
                  disabled={linking}
                  className="text-amber-700 bg-amber-50 hover:bg-amber-100 border-amber-200 shrink-0"
                >
                  Link
                </Button>
              </div>
            );
          })
        )}
      </div>
    </Modal>
  );
}
