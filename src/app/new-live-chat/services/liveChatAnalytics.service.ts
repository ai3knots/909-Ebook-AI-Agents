import {
  formatCallbackDisplay,
  resolveClientTimezoneInfo,
} from '@/lib/callScheduleHelper';
import {
  ChatFilterType,
  DiscoverySubFilterType,
  DateRangePresetType,
  CallFilterType,
  ScheduledFilterType,
  LeadFilterType,
  UnifiedCallRow,
  ScheduledCallRow,
  UnifiedDrawerTarget,
  ResolvedDrawerData,
  VisitorStats,
  getLeadIdStr,
  isRealPhone,
  hasVisitorChatted,
  getVisitorTrafficDetails,
  getVisitorDomain,
  getVisitorCountryName,
  getVisitorCountryBucket,
  resolveVisitorDisplayName,
} from '../components/types';

export interface DashboardLookupMaps {
  leadById: Map<string, any>;
  chatsByLeadId: Map<string, any[]>;
  callsByLeadId: Map<string, any[]>;
}

/**
 * Builds O(1) lookup maps for Leads, Chats-by-Lead, and Calls-by-Lead.
 */
export function buildDashboardLookupMaps(
  leads: any[],
  chats: any[],
  calls: any[]
): DashboardLookupMaps {
  const leadById = new Map<string, any>();
  for (const l of leads) {
    leadById.set(getLeadIdStr(l), l);
  }
  for (const c of chats) {
    if (c.leadId && typeof c.leadId === 'object') {
      const id = getLeadIdStr(c.leadId);
      if (id && !leadById.has(id)) leadById.set(id, c.leadId);
    }
  }

  const chatsByLeadId = new Map<string, any[]>();
  for (const c of chats) {
    const lid = getLeadIdStr(c.leadId);
    if (!lid) continue;
    const arr = chatsByLeadId.get(lid) || [];
    arr.push(c);
    chatsByLeadId.set(lid, arr);
  }

  const callsByLeadId = new Map<string, any[]>();
  for (const cl of calls) {
    const lid = getLeadIdStr(cl.leadId);
    if (!lid) continue;
    const arr = callsByLeadId.get(lid) || [];
    arr.push(cl);
    callsByLeadId.set(lid, arr);
  }

  return { leadById, chatsByLeadId, callsByLeadId };
}

/**
 * Merges CallLog entries and Scheduled/Retry Leads into a unified sorted list.
 */
export function buildUnifiedCallRows(
  calls: any[],
  leads: any[],
  leadById: Map<string, any>
): UnifiedCallRow[] {
  const rows: UnifiedCallRow[] = [];

  for (const cl of calls) {
    const lid = getLeadIdStr(cl.leadId);
    const leadObj = (typeof cl.leadId === 'object' ? cl.leadId : null) || leadById.get(lid);
    const authorName = leadObj
      ? `${leadObj.firstName || ''} ${leadObj.lastName || ''}`.trim() || 'Author'
      : 'Author';
    const phone = cl.confirmedPhone || leadObj?.phoneNumber || '';
    const email = cl.confirmedEmail || leadObj?.email || '';

    const callCbDisplay = formatCallbackDisplay({
      preferredCallbackTime: cl.preferredCallbackTime || leadObj?.preferredCallbackTime,
      preferredTimezone: leadObj?.preferredTimezone,
      context: leadObj?.context,
      phoneNumber: phone,
      updatedAt: cl.updatedAt || leadObj?.updatedAt,
      callDelayMinutes: leadObj?.callDelayMinutes,
    });

    rows.push({
      rowKey: `call_${cl._id}`,
      kind: 'call_log',
      callLog: cl,
      lead: leadObj,
      leadId: lid,
      authorName,
      phone,
      email,
      status: cl.callStatus || 'completed',
      outcome: cl.callOutcome || cl.lastCompletedStage || cl.callStatus || 'Call Logged',
      durationSecs: cl.callDurationSecs || 0,
      summary: cl.callSummary || cl.callErrorReason || 'Voice consultation call.',
      conversationId: cl.elevenlabsConversationId || '',
      scheduledTime: callCbDisplay.hasSchedule ? callCbDisplay.combinedText : '',
      attempts: leadObj?.callAttempts || 1,
      timestamp: cl.createdAt || cl.updatedAt || new Date().toISOString(),
    });
  }

  for (const l of leads) {
    const isScheduled =
      Boolean(l.preferredCallbackTime) ||
      Boolean(l.activeScheduleToken) ||
      l.status === 'scheduled' ||
      l.status === 'retry_scheduled' ||
      l.callStatus === 'scheduled' ||
      l.callStatus === 'voicemail_retry' ||
      l.callStatus === 'initiating';

    if (!isScheduled) continue;

    const lid = getLeadIdStr(l);
    const leadCbDisplay = formatCallbackDisplay(l);
    rows.push({
      rowKey: `sched_${lid}`,
      kind: 'scheduled',
      lead: l,
      leadId: lid,
      authorName: `${l.firstName || ''} ${l.lastName || ''}`.trim() || 'Author',
      phone: l.phoneNumber || '',
      email: l.email || '',
      status: l.callStatus || l.status || 'scheduled',
      outcome:
        l.callStatus === 'voicemail_retry' ? 'Voicemail Retry Queue' : 'Scheduled Callback',
      durationSecs: 0,
      summary: leadCbDisplay.hasSchedule
        ? `Callback scheduled for ${leadCbDisplay.combinedText}`
        : 'Queued for automated callback / follow-up',
      conversationId: '',
      scheduledTime: leadCbDisplay.hasSchedule ? leadCbDisplay.combinedText : 'Pending Time',
      attempts: l.callAttempts || 0,
      timestamp: l.updatedAt || l.createdAt || new Date().toISOString(),
    });
  }

  return rows.sort(
    (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
  );
}

/**
 * Formats a Date into `YYYY-MM-DD` in US Eastern Time (`America/New_York`).
 */
function getPktDateKey(d: Date): string {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/New_York',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(d);
    const y = parts.find((p) => p.type === 'year')?.value || '';
    const m = parts.find((p) => p.type === 'month')?.value || '';
    const day = parts.find((p) => p.type === 'day')?.value || '';
    return `${y}-${m}-${day}`;
  } catch {
    return d.toISOString().slice(0, 10);
  }
}

/**
 * Filters chat/visitor sessions by the selected Date Range preset (or custom `YYYY-MM-DD`)
 * AND optional Domain filter (`domainFilter`).
 */
export function filterChatsByDateRange(
  chats: any[],
  dateRangePreset: DateRangePresetType,
  customDateFilter: string,
  now: number,
  domainFilter: string = 'all',
  countryFilter: string = 'all'
): any[] {
  const todayKeyPkt = getPktDateKey(new Date(now));
  const yesterdayKeyPkt = getPktDateKey(new Date(now - 24 * 60 * 60 * 1000));

  return chats.filter((c) => {
    if (domainFilter && domainFilter !== 'all') {
      const domain = getVisitorDomain(c);
      if (domain.toLowerCase() !== domainFilter.toLowerCase()) {
        return false;
      }
    }

    if (countryFilter && countryFilter !== 'all') {
      const bucket = getVisitorCountryBucket(c);
      const exactCountry = getVisitorCountryName(c);
      const cf = countryFilter.toLowerCase();
      if (cf === 'usa' || cf === 'pakistan' || cf === 'other') {
        if (bucket.toLowerCase() !== cf) return false;
      } else if (exactCountry.toLowerCase() !== cf) {
        return false;
      }
    }

    if (dateRangePreset === 'all' && !customDateFilter) return true;

    const rawDate =
      c.rawWebhookPayload?.visitor?.firstVisitedAt || c.createdAt || c.updatedAt;
    if (!rawDate) return false;
    const d = new Date(rawDate);
    if (Number.isNaN(d.getTime())) return false;

    const recordKeyPkt = getPktDateKey(d);

    if (dateRangePreset === 'custom' && customDateFilter) {
      return recordKeyPkt === customDateFilter;
    }
    if (dateRangePreset === 'today') {
      return recordKeyPkt === todayKeyPkt;
    }
    if (dateRangePreset === 'yesterday') {
      return recordKeyPkt === yesterdayKeyPkt;
    }
    if (dateRangePreset === '7d') {
      return now - d.getTime() <= 7 * 24 * 60 * 60 * 1000;
    }
    if (dateRangePreset === '30d') {
      return now - d.getTime() <= 30 * 24 * 60 * 60 * 1000;
    }
    return true;
  });
}

/**
 * Computes Visitor-to-Chat Ratio, Google Ads/UTM count, and Bounce count.
 */
export function computeVisitorStats(dateFilteredChats: any[]): VisitorStats {
  const totalVisitors = dateFilteredChats.length;
  const engagedChats = dateFilteredChats.filter((c) => hasVisitorChatted(c)).length;
  const visitedOnly = totalVisitors - engagedChats;
  const googleAdsVisitors = dateFilteredChats.filter(
    (c) => getVisitorTrafficDetails(c).isGoogleAds
  ).length;
  const leadsCapturedCount = dateFilteredChats.filter((c) => {
    const lid = getLeadIdStr(c.leadId);
    const out = (c.chatOutcome || '').toLowerCase();
    return Boolean(lid) || out.includes('lead') || out.includes('captured');
  }).length;

  const visitorToChatRatio =
    totalVisitors > 0 ? Math.round((engagedChats / totalVisitors) * 1000) / 10 : 0;
  const chatToLeadRatio =
    engagedChats > 0 ? Math.round((leadsCapturedCount / engagedChats) * 1000) / 10 : 0;

  return {
    totalVisitors,
    engagedChats,
    visitedOnly,
    googleAdsVisitors,
    leadsCapturedCount,
    visitorToChatRatio,
    chatToLeadRatio,
  };
}

/**
 * Filters Chats & Visitors according to search query, main chat filter, and discovery sub-filter.
 */
export function filterChatsAndVisitors(
  dateFilteredChats: any[],
  leadById: Map<string, any>,
  callsByLeadId: Map<string, any[]>,
  searchQuery: string,
  chatFilter: ChatFilterType,
  discoverySubFilter: DiscoverySubFilterType,
  countryFilter: string = 'all'
): any[] {
  const q = searchQuery.trim().toLowerCase();

  return dateFilteredChats.filter((c) => {
    const lid = getLeadIdStr(c.leadId);
    const leadObj = (typeof c.leadId === 'object' ? c.leadId : null) || leadById.get(lid);
    const authorName = resolveVisitorDisplayName(c, leadObj);
    const phone = leadObj?.phoneNumber || '';
    const email = leadObj?.email || '';
    const summary = c.chatSummary || '';
    const outcome = (c.chatOutcome || '').toLowerCase();
    const psid = c.senderPsid || '';
    const country = getVisitorCountryName(c);
    const city = c.city || c.rawWebhookPayload?.visitor?.city || '';
    const ip = c.ip || c.rawWebhookPayload?.visitor?.ip || '';
    const pageUrl = c.pageUrl || c.rawWebhookPayload?.visitor?.pageUrl || '';
    const domain = getVisitorDomain(c);
    const hasChatted = hasVisitorChatted(c);
    const traffic = getVisitorTrafficDetails(c);

    if (countryFilter && countryFilter !== 'all') {
      const bucket = getVisitorCountryBucket(c);
      const cf = countryFilter.toLowerCase();
      if (cf === 'usa' || cf === 'pakistan' || cf === 'other') {
        if (bucket.toLowerCase() !== cf) return false;
      } else if (country.toLowerCase() !== cf) {
        return false;
      }
    }

    if (q) {
      const hit =
        authorName.toLowerCase().includes(q) ||
        phone.toLowerCase().includes(q) ||
        email.toLowerCase().includes(q) ||
        summary.toLowerCase().includes(q) ||
        psid.toLowerCase().includes(q) ||
        country.toLowerCase().includes(q) ||
        city.toLowerCase().includes(q) ||
        ip.toLowerCase().includes(q) ||
        pageUrl.toLowerCase().includes(q) ||
        domain.toLowerCase().includes(q) ||
        traffic.utmCampaign.toLowerCase().includes(q) ||
        traffic.utmSource.toLowerCase().includes(q);
      if (!hit) return false;
    }

    if (chatFilter === 'all') return hasChatted;
    if (chatFilter === 'lead_captured') {
      return outcome.includes('lead') || outcome.includes('captured') || Boolean(lid);
    }
    if (chatFilter === 'call_triggered') {
      const linkedCalls = lid ? callsByLeadId.get(lid)?.length || 0 : 0;
      return outcome.includes('call') || outcome.includes('sched') || linkedCalls > 0;
    }
    if (chatFilter === 'takeover') return c.agentEnabled === false;
    if (chatFilter === 'discovery') {
      if (discoverySubFilter === 'visited_only') return !hasChatted;
      if (discoverySubFilter === 'chatted_no_lead') return hasChatted && !lid;
      if (discoverySubFilter === 'google_ads') return traffic.isGoogleAds;
      return true;
    }

    return true;
  });
}

/**
 * Filters Unified Call Rows for Tab 2.
 */
export function filterUnifiedCalls(
  unifiedCallRows: UnifiedCallRow[],
  searchQuery: string,
  callFilter: CallFilterType
): UnifiedCallRow[] {
  const q = searchQuery.trim().toLowerCase();
  return unifiedCallRows.filter((r) => {
    if (q) {
      const hit =
        r.authorName.toLowerCase().includes(q) ||
        r.phone.toLowerCase().includes(q) ||
        r.email.toLowerCase().includes(q) ||
        r.summary.toLowerCase().includes(q) ||
        r.outcome.toLowerCase().includes(q) ||
        r.scheduledTime.toLowerCase().includes(q);
      if (!hit) return false;
    }

    const st = r.status.toLowerCase();
    if (callFilter === 'recorded') {
      return (
        r.kind === 'call_log' &&
        (Boolean(r.conversationId) || st === 'completed' || st === 'initiated')
      );
    }
    if (callFilter === 'scheduled') {
      return r.kind === 'scheduled' || st.includes('sched') || st.includes('retry');
    }
    if (callFilter === 'failed') {
      return (
        st.includes('fail') ||
        st.includes('error') ||
        st.includes('no-answer') ||
        st.includes('busy')
      );
    }
    return true;
  });
}

/**
 * Filters Website Live Chat Leads for Tab 4.
 */
export function filterLiveChatLeads(
  leads: any[],
  callsByLeadId: Map<string, any[]>,
  searchQuery: string,
  leadFilter: LeadFilterType
): any[] {
  const q = searchQuery.trim().toLowerCase();
  return leads.filter((l) => {
    const lid = getLeadIdStr(l);
    const name = `${l.firstName || ''} ${l.lastName || ''}`.trim();
    const phone = isRealPhone(l.phoneNumber) ? l.phoneNumber : '';
    const email = l.email || '';
    const topic = l.bookTopic || '';
    const context = l.context || '';

    if (q) {
      const hit =
        name.toLowerCase().includes(q) ||
        phone.toLowerCase().includes(q) ||
        email.toLowerCase().includes(q) ||
        topic.toLowerCase().includes(q) ||
        context.toLowerCase().includes(q);
      if (!hit) return false;
    }

    if (leadFilter === 'with_phone') return Boolean(phone);
    if (leadFilter === 'email_only') return !phone && Boolean(email);
    if (leadFilter === 'scheduled') {
      return (
        Boolean(l.preferredCallbackTime) ||
        l.status === 'scheduled' ||
        l.callStatus === 'scheduled'
      );
    }
    if (leadFilter === 'called') {
      return (callsByLeadId.get(lid)?.length || 0) > 0 || l.callStatus === 'completed';
    }

    return true;
  });
}

/**
 * Formats the live US Eastern Time digital clock string.
 */
export function formatCurrentPktClock(now: number): string {
  try {
    return (
      new Intl.DateTimeFormat('en-US', {
        timeZone: 'America/New_York',
        weekday: 'short',
        month: 'short',
        day: 'numeric',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: true,
      }).format(new Date(now)) + ' EST'
    );
  } catch {
    return new Date(now).toISOString().slice(11, 19) + ' UTC';
  }
}

/**
 * Builds ScheduledCallRow[] with US Eastern Time (EST) formatting.
 */
export function buildScheduledCallRows(
  leads: any[],
  chatsByLeadId: Map<string, any[]>
): ScheduledCallRow[] {
  const list: ScheduledCallRow[] = [];

  for (const l of leads) {
    const isSched =
      Boolean(l.preferredCallbackTime) ||
      Boolean(l.activeScheduleToken) ||
      l.status === 'scheduled' ||
      l.status === 'retry_scheduled' ||
      l.status === 'scheduled_human' ||
      l.callStatus === 'scheduled' ||
      l.callStatus === 'voicemail_retry' ||
      l.callStatus === 'human_scheduled' ||
      l.callStatus === 'initiating';

    if (!isSched) continue;

    const lid = getLeadIdStr(l);
    const linkedChat = chatsByLeadId.get(lid)?.[0];
    const rawTimeStr = (l.preferredCallbackTime || '').trim();

    let targetDate: Date | null = null;
    if (rawTimeStr) {
      const directD = new Date(rawTimeStr);
      if (!isNaN(directD.getTime())) {
        targetDate = directD;
      } else {
        const relMatch = rawTimeStr.match(/(?:in|after)?\s*(\d+)\s*(?:min|minute|mins)/i);
        if (relMatch) {
          const mins = parseInt(relMatch[1], 10);
          const anchor = new Date(l.updatedAt || l.createdAt || Date.now()).getTime();
          targetDate = new Date(anchor + mins * 60 * 1000);
        }
      }
    }

    let pktFull = rawTimeStr || 'Pending Time';
    let pktTime = '';
    let pktDate = '';
    let usTimeStr = '';

    if (targetDate && !isNaN(targetDate.getTime())) {
      try {
        pktFull =
          new Intl.DateTimeFormat('en-US', {
            timeZone: 'America/New_York',
            weekday: 'short',
            month: 'short',
            day: 'numeric',
            year: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
            hour12: true,
          }).format(targetDate) + ' EST';

        pktTime =
          new Intl.DateTimeFormat('en-US', {
            timeZone: 'America/New_York',
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
            hour12: true,
          }).format(targetDate) + ' EST';

        pktDate = new Intl.DateTimeFormat('en-US', {
          timeZone: 'America/New_York',
          weekday: 'short',
          month: 'short',
          day: 'numeric',
          year: 'numeric',
        }).format(targetDate);

        usTimeStr =
          new Intl.DateTimeFormat('en-US', {
            timeZone: 'America/New_York',
            month: 'short',
            day: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
            hour12: true,
          }).format(targetDate) + ' EST';
      } catch {
        pktFull = rawTimeStr || 'Invalid Date';
      }
    }

    const tzInfo = resolveClientTimezoneInfo(
      l.preferredTimezone,
      l.context,
      rawTimeStr,
      l.phoneNumber
    );
    let clientTime: string | null = null;
    if (targetDate && !isNaN(targetDate.getTime()) && tzInfo.isDifferentFromEst) {
      try {
        clientTime =
          new Intl.DateTimeFormat('en-US', {
            timeZone: tzInfo.ianaTz,
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
            hour12: true,
          }).format(targetDate) + ` ${tzInfo.abbrev}`;
      } catch {
        clientTime = null;
      }
    }

    let originalAsk = rawTimeStr;
    if (l.context && /Scheduled callback for ([^\n|]+)/i.test(l.context)) {
      const m = l.context.match(/Scheduled callback for ([^\n|]+)/i);
      if (m?.[1]) originalAsk = m[1].trim();
    }

    list.push({
      rowKey: `sched_${lid}`,
      lead: l,
      leadId: lid,
      authorName: `${l.firstName || ''} ${l.lastName || ''}`.trim() || 'Author',
      phone: l.phoneNumber || '',
      email: l.email || '',
      city: l.city || linkedChat?.city,
      country: l.country || linkedChat?.country,
      countryCode: l.countryCode || linkedChat?.countryCode,
      ip: l.ip || linkedChat?.ip,
      bookTopic: l.bookTopic,
      writingStage: l.writingStage,
      rawScheduledStr: rawTimeStr,
      targetDate,
      pktFull,
      pktTime,
      pktDate,
      usTimeStr,
      clientTime,
      clientTzAbbrev: tzInfo.abbrev,
      originalAsk,
      status: l.callStatus || l.status || 'scheduled',
      callType: l.callType || 'auto',
      scheduleToken: l.activeScheduleToken,
      attempts: l.callAttempts || 0,
      context: l.context,
      updatedAt: l.updatedAt || l.createdAt || new Date().toISOString(),
      createdAt: l.createdAt || new Date().toISOString(),
      linkedChat,
    });
  }

  return list.sort((a, b) => {
    const timeA = a.targetDate ? a.targetDate.getTime() : Infinity;
    const timeB = b.targetDate ? b.targetDate.getTime() : Infinity;
    return timeA - timeB;
  });
}

/**
 * Filters ScheduledCallRow[] for Tab 3.
 */
export function filterScheduledCalls(
  scheduledCallRows: ScheduledCallRow[],
  searchQuery: string,
  scheduledFilter: ScheduledFilterType,
  now: number
): ScheduledCallRow[] {
  const q = searchQuery.trim().toLowerCase();
  return scheduledCallRows.filter((r) => {
    if (q) {
      const hit =
        r.authorName.toLowerCase().includes(q) ||
        r.phone.toLowerCase().includes(q) ||
        r.email.toLowerCase().includes(q) ||
        (r.bookTopic || '').toLowerCase().includes(q) ||
        (r.scheduleToken || '').toLowerCase().includes(q) ||
        (r.city || '').toLowerCase().includes(q) ||
        (r.country || '').toLowerCase().includes(q) ||
        r.originalAsk.toLowerCase().includes(q) ||
        r.pktFull.toLowerCase().includes(q);
      if (!hit) return false;
    }

    if (scheduledFilter === 'under1h') {
      if (!r.targetDate) return false;
      const diffMs = r.targetDate.getTime() - now;
      return diffMs > 0 && diffMs <= 60 * 60 * 1000;
    }
    if (scheduledFilter === 'today') {
      if (!r.targetDate) return false;
      const d1 = new Intl.DateTimeFormat('en-US', {
        timeZone: 'America/New_York',
        year: 'numeric',
        month: 'numeric',
        day: 'numeric',
      }).format(r.targetDate);
      const d2 = new Intl.DateTimeFormat('en-US', {
        timeZone: 'America/New_York',
        year: 'numeric',
        month: 'numeric',
        day: 'numeric',
      }).format(new Date(now));
      return d1 === d2;
    }
    if (scheduledFilter === 'retries') {
      return r.status === 'voicemail_retry' || (r.scheduleToken || '').startsWith('vm_retry');
    }
    if (scheduledFilter === 'inngest') {
      return (r.scheduleToken || '').startsWith('sched_') || r.status === 'scheduled';
    }

    return true;
  });
}

/**
 * Resolves combined Lead + Chat + Call records for the Unified Slide-Over Drawer.
 */
export function resolveUnifiedDrawerData(
  drawerTarget: UnifiedDrawerTarget | null,
  chats: any[],
  leadById: Map<string, any>,
  chatsByLeadId: Map<string, any[]>,
  callsByLeadId: Map<string, any[]>
): ResolvedDrawerData | null {
  if (!drawerTarget) return null;

  const primaryChat = drawerTarget.chatId
    ? chats.find((c) => c._id === drawerTarget.chatId)
    : null;
  const lid = drawerTarget.leadId || getLeadIdStr(primaryChat?.leadId);
  const leadObj =
    (lid ? leadById.get(lid) : null) ||
    (typeof primaryChat?.leadId === 'object' ? primaryChat.leadId : null);

  const relatedChats = lid
    ? chatsByLeadId.get(lid) || (primaryChat ? [primaryChat] : [])
    : primaryChat
      ? [primaryChat]
      : [];

  const relatedCalls = lid ? callsByLeadId.get(lid) || [] : [];

  const displayName = resolveVisitorDisplayName(primaryChat || relatedChats[0], leadObj);

  return {
    leadId: lid,
    lead: leadObj,
    primaryChat: primaryChat || relatedChats[0] || null,
    chats: relatedChats,
    calls: relatedCalls,
    displayName,
  };
}

