'use client';

import React from 'react';
import Link from 'next/link';
import { 
  User, 
  RefreshCw, 
  BookOpen, 
  ArrowRight, 
  PhoneCall, 
  MessageCircle,
  CheckCheck
} from 'lucide-react';
import { formatSeenTime } from './ChatMessageItem';

function InstagramIcon({ className = 'w-2.5 h-2.5' }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <rect width="20" height="20" x="2" y="2" rx="5" ry="5" />
      <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z" />
      <line x1="17.5" x2="17.51" y1="6.5" y2="6.5" />
    </svg>
  );
}

interface ChatAuthorProfileCardProps {
  authorName: string;
  profilePic?: string | null;
  socialUsername?: string;
  platform: 'messenger' | 'instagram' | 'web';
  senderPsid?: string;
  authorPhone?: string | null;
  authorEmail?: string | null;
  bookTopic?: string | null;
  writingStage?: string | null;
  services?: string[];
  recommendedAction?: string | null;
  isSyncingProfile: boolean;
  onSyncProfile: () => void;
  leadId?: any;
  isCalling: boolean;
  onTriggerVoiceCall: (leadId: string) => void;
  lastSeenAt?: string | Date | null;
}

export default function ChatAuthorProfileCard({
  authorName,
  profilePic,
  socialUsername,
  platform,
  senderPsid,
  authorPhone,
  authorEmail,
  bookTopic,
  writingStage,
  services = [],
  recommendedAction,
  isSyncingProfile,
  onSyncProfile,
  leadId,
  isCalling,
  onTriggerVoiceCall,
  lastSeenAt,
}: ChatAuthorProfileCardProps) {
  const isMessenger = platform === 'messenger';
  const isInstagram = platform === 'instagram';

  const resolvedLeadId = leadId ? (typeof leadId === 'object' ? leadId._id : leadId) : null;

  return (
    <div className="bg-white rounded-2xl p-5 sm:p-6 shadow-sm border border-slate-200/80 space-y-4">
      {/* Header & Sync */}
      <div className="flex items-center justify-between">
        <span className="text-xs font-bold text-slate-400 uppercase tracking-wider block">
          Author Identity
        </span>
        <div className="flex items-center gap-2">
          {socialUsername && (
            <span className="text-[11px] font-bold text-indigo-700 bg-indigo-50 border border-indigo-200/60 px-2 py-0.5 rounded-md">
              @{socialUsername}
            </span>
          )}
          <button
            onClick={onSyncProfile}
            disabled={isSyncingProfile}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white border border-slate-200 hover:border-amber-400 text-slate-700 hover:text-amber-800 text-xs font-bold shadow-2xs transition-all cursor-pointer disabled:opacity-50"
            title="Sync this profile details from Meta Graph API & transcripts"
          >
            <RefreshCw className={`w-3 h-3 text-amber-500 ${isSyncingProfile ? 'animate-spin' : ''}`} />
            <span>{isSyncingProfile ? 'Syncing...' : 'Sync Profile'}</span>
          </button>
        </div>
      </div>

      {/* Author Avatar & Name Banner */}
      <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/60 flex items-center gap-3.5">
        {profilePic ? (
          <div
            className={`p-0.5 rounded-full shrink-0 ${
              isInstagram ? 'bg-gradient-to-tr from-[#f09433] via-[#dc2743] to-[#bc1888] shadow-sm' : ''
            }`}
          >
            <img
              src={profilePic}
              alt={authorName || 'Author'}
              className="w-12 h-12 rounded-full object-cover ring-2 ring-white shadow-sm"
            />
          </div>
        ) : (
          <div
            className={`w-12 h-12 rounded-full flex items-center justify-center font-black text-sm text-white shadow-sm shrink-0 ${
              isInstagram
                ? 'bg-gradient-to-tr from-yellow-400 via-pink-500 to-purple-600'
                : isMessenger
                ? 'bg-gradient-to-tr from-[#0084FF] to-[#00C6FF]'
                : 'bg-gradient-to-tr from-amber-500 to-orange-600'
            }`}
          >
            {(authorName || 'A').charAt(0).toUpperCase()}
          </div>
        )}
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="font-extrabold text-slate-900 text-sm truncate">
              {authorName || 'Anonymous Visitor'}
            </span>
            {isInstagram ? (
              <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-pink-100 text-pink-700 flex items-center gap-1">
                <InstagramIcon className="w-2.5 h-2.5" /> Instagram
              </span>
            ) : isMessenger ? (
              <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-blue-100 text-[#0084FF] flex items-center gap-1">
                <MessageCircle className="w-2.5 h-2.5" /> Messenger
              </span>
            ) : (
              <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-100 text-amber-800">Web</span>
            )}
          </div>
          <p className="text-xs text-slate-500 font-mono mt-0.5 truncate">
            {socialUsername ? `@${socialUsername}` : senderPsid ? `PSID: ${senderPsid}` : 'Web Visitor'}
          </p>
          {lastSeenAt ? (
            <div className="flex items-center gap-1.5 mt-1 text-[11px] font-semibold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-md border border-emerald-200/50 w-fit">
              <CheckCheck className="w-3.5 h-3.5 text-emerald-500" />
              <span>Seen {formatSeenTime(lastSeenAt)}</span>
            </div>
          ) : (
            <p className="text-[11px] text-slate-400 font-medium mt-1">
              Awaiting read receipt
            </p>
          )}
        </div>
      </div>

      {/* Phone & Email Cards */}
      <div className="grid grid-cols-2 gap-3 text-xs">
        <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/60">
          <span className="text-[10px] text-slate-400 font-semibold uppercase block">Phone Number</span>
          <span className="font-extrabold text-slate-800 text-[13px] font-mono truncate block mt-0.5">
            {authorPhone || 'Not Provided'}
          </span>
        </div>

        <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/60">
          <span className="text-[10px] text-slate-400 font-semibold uppercase block">Email Address</span>
          <span className="font-extrabold text-slate-800 text-[13px] truncate block mt-0.5">
            {authorEmail || 'Not Provided'}
          </span>
        </div>
      </div>

      {/* Book Project Insights */}
      {(bookTopic || writingStage) && (
        <div className="p-3.5 rounded-xl bg-amber-50/60 border border-amber-200/80 space-y-1.5">
          <div className="flex items-center gap-1.5 text-xs font-black uppercase tracking-wider text-amber-900">
            <BookOpen size={13} className="text-amber-600" />
            Book Specifications
          </div>
          {bookTopic && (
            <p className="text-xs text-slate-700 font-medium">
              <span className="text-slate-400 font-normal">Topic / Genre:</span> <strong>{bookTopic}</strong>
            </p>
          )}
          {writingStage && (
            <p className="text-xs text-slate-700 font-medium capitalize">
              <span className="text-slate-400 font-normal">Manuscript Stage:</span>{' '}
              <strong>{writingStage.replace(/_/g, ' ')}</strong>
            </p>
          )}
        </div>
      )}

      {/* Services Discussed Tags */}
      {services.length > 0 && (
        <div className="space-y-1.5 pt-1">
          <span className="text-[11px] font-bold text-slate-500 block">Services Discussed:</span>
          <div className="flex flex-wrap gap-1.5">
            {services.map((srv: string, idx: number) => (
              <span
                key={idx}
                className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 text-[11px] font-semibold border border-slate-200/80"
              >
                {srv}
              </span>
            ))}
          </div>
        </div>
      )}

      {/* Actionable Next Step */}
      {recommendedAction && (
        <div className="p-3 rounded-xl bg-indigo-50/70 border border-indigo-100 text-indigo-900 text-xs">
          <span className="font-bold block mb-0.5">🎯 Recommended Next Step:</span>
          <p className="leading-relaxed text-indigo-950 font-medium">{recommendedAction}</p>
        </div>
      )}

      {/* CRM Lead Link & Voice Calling Trigger */}
      <div className="pt-3 border-t border-slate-100 space-y-2.5">
        {resolvedLeadId ? (
          <div className="space-y-2">
            <Link
              href={`/leads/${resolvedLeadId}`}
              className="w-full flex items-center justify-between p-3 rounded-xl bg-slate-50 hover:bg-amber-50/60 border border-slate-200 hover:border-amber-300/80 text-xs font-bold text-slate-800 hover:text-amber-900 transition-all group"
            >
              <span className="flex items-center gap-2">
                <User className="w-4 h-4 text-amber-500" />
                View Linked Lead Profile in CRM
              </span>
              <ArrowRight className="w-4 h-4 text-slate-400 group-hover:text-amber-600 transition-transform group-hover:translate-x-0.5" />
            </Link>

            {authorPhone && (
              <button
                onClick={() => onTriggerVoiceCall(resolvedLeadId)}
                disabled={isCalling}
                className="w-full py-3 px-4 bg-gradient-to-r from-amber-500 via-amber-600 to-orange-600 hover:opacity-95 text-white rounded-xl text-xs font-extrabold flex items-center justify-center gap-2 shadow-[0_4px_12px_rgba(245,158,11,0.35)] transition-all hover:-translate-y-0.5 disabled:opacity-50 cursor-pointer"
              >
                <PhoneCall className="w-4 h-4" />
                {isCalling ? 'Dialing Lead...' : 'Trigger Outbound Voice Call via ElevenLabs'}
              </button>
            )}
          </div>
        ) : (
          <div className="text-center p-3 rounded-xl bg-slate-50 border border-slate-100 text-xs text-slate-500 font-medium">
            Author did not submit phone contact during this session.
          </div>
        )}
      </div>
    </div>
  );
}
