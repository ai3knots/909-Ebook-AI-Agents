/**
 * Single source of truth for CRM lead/chat channel detection and badge styling.
 * Safe in both Server and Client components.
 */

export type LeadChannelKey =
  | 'live_chat'
  | 'signup_form'
  | 'instagram'
  | 'messenger'
  | 'inbound'
  | 'batch'
  | 'manual';

export interface LeadChannelMeta {
  key: LeadChannelKey;
  label: string;
  shortLabel: string;
  badgeClass: string;
}

export const CHANNEL_META: Record<LeadChannelKey, LeadChannelMeta> = {
  live_chat: {
    key: 'live_chat',
    label: 'Website Live Chat',
    shortLabel: 'Live Chat',
    badgeClass: 'text-amber-800 bg-amber-50 border-amber-200/80',
  },
  signup_form: {
    key: 'signup_form',
    label: 'Website Sign Up',
    shortLabel: 'Website Sign Up',
    badgeClass: 'text-emerald-700 bg-emerald-50 border-emerald-200/80',
  },
  instagram: {
    key: 'instagram',
    label: 'Instagram Direct',
    shortLabel: 'Instagram Direct',
    badgeClass: 'text-pink-700 bg-gradient-to-r from-pink-50 to-purple-50 border-pink-200/80',
  },
  messenger: {
    key: 'messenger',
    label: 'Meta Messenger',
    shortLabel: 'Meta Messenger',
    badgeClass: 'text-blue-700 bg-blue-50 border-blue-200/80',
  },
  inbound: {
    key: 'inbound',
    label: 'Inbound',
    shortLabel: 'Inbound',
    badgeClass: 'text-cyan-800 bg-cyan-50 border-cyan-200/80',
  },
  batch: {
    key: 'batch',
    label: 'Batch / CSV',
    shortLabel: 'Batch',
    badgeClass: 'text-indigo-700 bg-indigo-50 border-indigo-200/60',
  },
  manual: {
    key: 'manual',
    label: 'Manual',
    shortLabel: 'Manual',
    badgeClass: 'text-slate-600 bg-slate-100 border-slate-200/80',
  },
};

export const CHANNEL_FILTER_OPTIONS = [
  { key: 'all', label: 'All Channels' },
  { key: 'live_chat', label: CHANNEL_META.live_chat.label },
  { key: 'signup_form', label: CHANNEL_META.signup_form.label },
  { key: 'human_ppc', label: 'Human PPC' },
  { key: 'bot_ppc', label: 'Bot PPC' },
  { key: 'instagram', label: CHANNEL_META.instagram.label },
  { key: 'messenger', label: CHANNEL_META.messenger.label },
  { key: 'inbound', label: CHANNEL_META.inbound.label },
  { key: 'batch', label: CHANNEL_META.batch.label },
  { key: 'manual', label: CHANNEL_META.manual.label },
] as const;

export interface ChannelDetectableLead {
  source?: string | null;
  leadSource?: string | null;
  batchName?: string | null;
  platform?: string | null;
  ppcOrigin?: string | null;
}

/**
 * Classifies a lead or chat record into a canonical CRM channel key.
 */
export function detectLeadChannel(lead?: ChannelDetectableLead | null): LeadChannelKey {
  if (!lead) return 'manual';
  if (lead.batchName) return 'batch';

  const source = String(lead.source || '');
  const leadSource = String(lead.leadSource || '');
  const platform = String(lead.platform || '');
  const combined = `${source} ${leadSource} ${platform}`;

  if (/instagram/i.test(combined)) return 'instagram';
  if (/messenger|facebook/i.test(combined)) return 'messenger';
  if (leadSource === 'signup_form' || /website\s*sign\s*up/i.test(source)) return 'signup_form';
  if (/live\s*chat|website\s*chat|web_chat|ppc/i.test(combined)) return 'live_chat';
  if (/inbound/i.test(combined)) return 'inbound';
  return 'manual';
}

/**
 * Returns true if the lead originated from social media (Instagram / Facebook Messenger / SMM).
 */
export function isSocialLead(lead?: ChannelDetectableLead | null): boolean {
  if (!lead) return false;
  const combined = `${lead.source || ''} ${lead.leadSource || ''} ${lead.platform || ''}`;
  return /facebook|instagram|social|messenger|smm/i.test(combined);
}
