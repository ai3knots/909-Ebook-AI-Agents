import connectDB from '@/lib/mongodb';
import ChatLogModel from '@/models/ChatLog';
import LeadModel from '@/models/Lead';
import CallLogModel from '@/models/CallLog';
import { formatCallbackDisplay } from '@/lib/callScheduleHelper';

export interface UnifiedAwarenessInput {
  lead?: any;
  chats?: any[];
  callLogs?: any[];
}

function formatShortDate(d?: Date | string | null): string {
  if (!d) return '';
  try {
    const dt = new Date(d);
    if (Number.isNaN(dt.getTime())) return '';
    return dt.toLocaleString('en-US', {
      timeZone: 'America/New_York',
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    }) + ' EST';
  } catch {
    return '';
  }
}

/**
 * Formats a concise, authoritative cross-channel awareness block covering
 * Voice Calls, Scheduled Callbacks, Sent/Drafted Emails, and Chat/Notes
 * so any advisor (Live Chat or Voice) can answer questions confidently.
 */
export function formatUnifiedLeadAwarenessBlock({
  lead,
  chats = [],
  callLogs = [],
}: UnifiedAwarenessInput): string {
  if (!lead && chats.length === 0 && callLogs.length === 0) {
    return '';
  }

  const lines: string[] = [
    '\n[UNIFIED CROSS-CHANNEL AWARENESS — CALLS, CHATS, EMAILS & SCHEDULE]:',
  ];

  // 1. Call Schedule Status
  const isScheduled = Boolean(
    (lead?.preferredCallbackTime && String(lead.preferredCallbackTime).trim() !== '') ||
      lead?.callStatus === 'scheduled' ||
      ['scheduled', 'callback_requested'].includes(String(lead?.followUpStatus || '').toLowerCase())
  );

  if (isScheduled && lead?.preferredCallbackTime) {
    const formatted = formatCallbackDisplay({
      preferredCallbackTime: lead.preferredCallbackTime,
      preferredTimezone: lead.preferredTimezone,
      context: lead.context,
      phoneNumber: lead.phoneNumber,
      updatedAt: lead.updatedAt ? new Date(lead.updatedAt).toISOString() : undefined,
      callDelayMinutes: lead.callDelayMinutes,
    });
    lines.push(`- Scheduled Callback: YES (${formatted.combinedText || lead.preferredCallbackTime})`);
  } else if (isScheduled) {
    lines.push('- Scheduled Callback: YES (callback requested, exact time pending confirmation)');
  } else {
    lines.push('- Scheduled Callback: NO (no future call currently scheduled)');
  }

  // 2. Voice Calls Awareness
  if (Array.isArray(callLogs) && callLogs.length > 0) {
    const recentCalls = callLogs.slice(0, 3).map((cl: any, idx: number) => {
      const when = formatShortDate(cl.createdAt);
      const outcome = cl.callOutcome || cl.callStatus || 'recorded';
      const dur = typeof cl.callDurationSecs === 'number' ? `${cl.callDurationSecs}s` : '';
      const sum = (cl.callSummary || '').trim();
      return `  ${idx + 1}. [${when || 'Recent'}] Status/Outcome: ${outcome}${dur ? ` (${dur})` : ''}${sum ? ` — ${sum}` : ''}`;
    });
    lines.push(`- Voice Call History (${callLogs.length} total):\n${recentCalls.join('\n')}`);
  } else if (lead?.lastCallOutcome && lead.lastCallOutcome !== 'no_interaction') {
    lines.push(
      `- Last Voice Call: ${lead.lastCallOutcome}${lead.lastCallSummary ? ` — ${lead.lastCallSummary}` : ''}`
    );
  } else {
    lines.push('- Voice Call History: No prior voice calls recorded yet.');
  }

  // 3. Sent & Pending Emails Awareness
  const emailHistory: any[] = Array.isArray(lead?.emailHistory) ? [...lead.emailHistory] : [];
  for (const c of chats) {
    const d = c?.followUpEmailDraft;
    if (d?.status === 'sent' && d?.subject) {
      const already = emailHistory.some(
        (e) => e.subject === d.subject && e.recipientEmail === d.recipientEmail
      );
      if (!already) {
        emailHistory.push({
          recipientEmail: d.recipientEmail,
          subject: d.subject,
          body: d.body,
          sentAt: d.sentAt || c.updatedAt,
          sentBy: d.sentBy || 'human_approved',
        });
      }
    }
  }

  // Check for author inbound replies
  const incomingReplies = emailHistory.filter(
    (e) =>
      e.sentBy === 'client_reply' ||
      e.direction === 'inbound' ||
      e.scenario === 'client_reply'
  );
  const outgoingEmails = emailHistory.filter(
    (e) =>
      e.sentBy !== 'client_reply' &&
      e.direction !== 'inbound' &&
      e.scenario !== 'client_reply'
  );

  if (incomingReplies.length > 0) {
    const recentReplies = incomingReplies.slice(0, 2).map((r: any, idx: number) => {
      const when = formatShortDate(r.sentAt);
      const snippet = String(r.body || '')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 220);
      const attInfo =
        Array.isArray(r.attachments) && r.attachments.length > 0
          ? ` | [Attached: ${r.attachments.map((a: any) => a.filename).join(', ')}]`
          : '';
      return `  ${idx + 1}. [${when || 'Received'}] Subject: "${r.subject}" | Message: "${snippet}"${attInfo}`;
    });
    lines.push(
      `- Author Email Replies (${incomingReplies.length} received):\n${recentReplies.join('\n')}`
    );
  }

  if (outgoingEmails.length > 0) {
    const recentEmails = outgoingEmails.slice(0, 3).map((em: any, idx: number) => {
      const when = formatShortDate(em.sentAt);
      const snippet = String(em.body || '')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 220);
      const attInfo =
        Array.isArray(em.attachments) && em.attachments.length > 0
          ? ` | [Attached: ${em.attachments.map((a: any) => a.filename).join(', ')}]`
          : '';
      return `  ${idx + 1}. [${when || 'Sent'}] To: ${em.recipientEmail || lead?.email || 'author'} | Subject: "${em.subject}"${snippet ? ` | Preview: "${snippet}${String(em.body || '').length > 220 ? '...' : ''}"` : ''}${attInfo}`;
    });
    lines.push(`- Emails Sent to Author (${outgoingEmails.length} total):\n${recentEmails.join('\n')}`);
  } else if (lead?.emailDraft?.status === 'pending_approval' && lead?.emailDraft?.subject) {
    lines.push(
      `- Email Status: Draft prepared ("${lead.emailDraft.subject}") awaiting CRM human approval (not sent yet).`
    );
  } else if (incomingReplies.length === 0) {
    lines.push('- Emails Sent to Author: None sent yet.');
  }

  // 4. Chat Summary Awareness (for voice or cross-session continuity)
  const latestChat = chats[0];
  if (latestChat?.chatSummary) {
    lines.push(`- Latest Chat Summary: ${latestChat.chatSummary}`);
  }

  // 5. Team Notes Awareness
  if (Array.isArray(lead?.humanNotes) && lead.humanNotes.length > 0) {
    const notesText = lead.humanNotes
      .slice(-3)
      .map((n: any) => n?.content)
      .filter(Boolean)
      .join(' | ');
    if (notesText) {
      lines.push(`- Internal Team Notes: ${notesText}`);
    }
  }

  lines.push(
    '- CONFIDENCE RULE: You have full visibility into the author’s calls, chats, emails, and schedule above. If the author asks whether an email was sent, what was discussed on a prior call/chat, or whether/when a call is scheduled, answer directly and accurately from these facts.'
  );

  return lines.join('\n');
}

/**
 * Loads unified cross-channel awareness (Calls, Emails, Schedule, Team Notes)
 * for an active Live Chat sessionId so the Live Chat agent stays fully aware.
 */
export async function loadUnifiedLeadAwarenessBySession(sessionId?: string): Promise<string> {
  if (!sessionId) return '';
  try {
    await connectDB();
    const chat = await ChatLogModel.findOne({ senderPsid: sessionId })
      .select('_id leadId senderPsid chatSummary followUpEmailDraft updatedAt')
      .lean();

    if (!chat) return '';

    let lead: any = null;
    if (chat.leadId) {
      lead = await LeadModel.findById(chat.leadId).lean();
    } else {
      lead = await LeadModel.findOne({ senderPsid: sessionId }).sort({ updatedAt: -1 }).lean();
    }

    if (!lead) {
      return formatUnifiedLeadAwarenessBlock({ chats: [chat] });
    }

    const callLogs = await CallLogModel.find({ leadId: lead._id })
      .sort({ createdAt: -1 })
      .limit(5)
      .lean();

    return formatUnifiedLeadAwarenessBlock({
      lead,
      chats: [chat],
      callLogs,
    });
  } catch (err: any) {
    console.warn('⚠️ [UnifiedContext] Non-blocking awareness load skipped:', err.message);
    return '';
  }
}

