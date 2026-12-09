import { NextRequest } from 'next/server';
import connectDB from '@/lib/mongodb';
import Lead from '@/models/Lead';
import { GET as inngestServeGet } from '@/app/api/inngest/route';

export const REGISTERED_INNGEST_FUNCTIONS = [
  {
    id: 'initiate-outbound-call',
    name: 'Initiate Outbound Call',
    trigger: 'event: calls/initiate',
    description: 'Delays (if auto) and triggers ElevenLabs outbound voice call for CRM leads.',
  },
  {
    id: 'schedule-chat-followup-call',
    name: 'Schedule Chat Follow-up Call',
    trigger: 'event: calls/schedule-chat-followup',
    description: 'Sleeps until author-requested callback or +3h auto-retry window and places ElevenLabs follow-up call.',
  },
  {
    id: 'sweep-chat-followups',
    name: 'Sweep Chat Follow-ups',
    trigger: 'cron: */10 * * * *',
    description: 'Runs every 10 minutes to sweep unanswered chats and flag overdue scheduled callbacks.',
  },
  {
    id: 'sweep-billing-payments',
    name: 'Sweep Billing Payments',
    trigger: 'cron: */15 * * * *',
    description: 'Checks open invoices and emails onboarding forms once a later payment shows paid.',
  },
];

async function probeEndpointWithTimeout(url: string, timeoutMs: number) {
  const started = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      method: 'GET',
      cache: 'no-store',
      signal: controller.signal,
    });
    const latencyMs = Date.now() - started;
    let bodySnippet: any = null;
    try {
      const text = await res.text();
      bodySnippet = JSON.parse(text);
    } catch {
      bodySnippet = null;
    }
    return {
      reachable: res.ok,
      status: res.status,
      latencyMs,
      body: bodySnippet,
      error: res.ok ? null : `HTTP ${res.status}`,
    };
  } catch (err: any) {
    return {
      reachable: false,
      status: 0,
      latencyMs: Date.now() - started,
      body: null,
      error: err?.name === 'AbortError' ? `Timed out after ${timeoutMs}ms` : err?.message || 'Unreachable',
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function buildInngestHealthReport(requestUrl?: string) {
  const checkedAt = new Date().toISOString();
  const envBaseUrl = (process.env.INNGEST_BASE_URL || '').trim();
  const isDevConfigured = Boolean(envBaseUrl || process.env.INNGEST_DEV);
  const hasEventKey = Boolean(process.env.INNGEST_EVENT_KEY?.trim());
  const hasSigningKey = Boolean(process.env.INNGEST_SIGNING_KEY?.trim());
  const mode: 'dev_server' | 'cloud' =
    isDevConfigured || (!hasEventKey && !hasSigningKey) ? 'dev_server' : 'cloud';

  // 1. Check /api/inngest handler directly in-process & inspect SDK serve output
  let handlerReachable = false;
  let handlerStatus = 0;
  let handlerLatencyMs = 0;
  let sdkMetadata: any = null;
  let handlerError: string | null = null;
  const serveUrl = requestUrl
    ? new URL('/api/inngest', requestUrl).toString()
    : `http://127.0.0.1:${process.env.PORT || 3000}/api/inngest`;

  try {
    const t0 = Date.now();
    const internalReq = new NextRequest(serveUrl, { method: 'GET' });
    const serveRes = await inngestServeGet(internalReq, { params: Promise.resolve({}) } as any);
    handlerLatencyMs = Date.now() - t0;
    handlerStatus = serveRes?.status || 0;
    handlerReachable = handlerStatus >= 200 && handlerStatus < 400;
    try {
      sdkMetadata = await serveRes.json();
    } catch {
      sdkMetadata = null;
    }
  } catch (err: any) {
    handlerReachable = false;
    handlerError = err?.message || 'Failed to invoke /api/inngest serve handler';
  }

  // 2. Check Inngest Dev Server connectivity if in dev mode (or INNGEST_BASE_URL configured)
  const devServerUrl = envBaseUrl || 'http://127.0.0.1:8288';
  let devServerProbe: {
    reachable: boolean;
    status: number;
    latencyMs: number;
    url: string;
    error: string | null;
  } = {
    reachable: false,
    status: 0,
    latencyMs: 0,
    url: devServerUrl,
    error: null,
  };

  if (mode === 'dev_server' || envBaseUrl) {
    const probeTarget = `${devServerUrl.replace(/\/+$/, '')}/health`;
    let probe = await probeEndpointWithTimeout(probeTarget, 2500);
    if (!probe.reachable) {
      const rootProbe = await probeEndpointWithTimeout(devServerUrl.replace(/\/+$/, ''), 2000);
      if (rootProbe.reachable || rootProbe.status > 0) {
        probe = rootProbe;
      }
    }
    devServerProbe = {
      reachable: probe.reachable || (probe.status > 0 && probe.status < 500),
      status: probe.status,
      latencyMs: probe.latencyMs,
      url: devServerUrl,
      error: probe.reachable || (probe.status > 0 && probe.status < 500) ? null : probe.error,
    };
  }

  // 3. Query MongoDB for upcoming future scheduled events + recent Inngest-backed executions
  let dbConnected = false;
  const summaryCounts = {
    scheduledCount: 0,
    dialingCount: 0,
    completedCount: 0,
    failedCount: 0,
  };
  const upcomingScheduledEvents: Array<{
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
  }> = [];
  const recentJobs: Array<{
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
  }> = [];

  try {
    await connectDB();
    dbConnected = true;

    const nowMs = Date.now();

    // 3A. Active upcoming / pending-sweep scheduled leads (soonest first)
    const scheduledLeads = await Lead.find({
      status: { $ne: 'not_interested' },
      followUpStatus: { $ne: 'cancelled' },
      $or: [
        { followUpStatus: { $in: ['callback_requested', 'auto_retry_scheduled'] } },
        { callStatus: 'scheduled' },
        { 'followUpHistory.status': { $in: ['scheduled', 'dialing'] } },
      ],
    })
      .select(
        'firstName lastName phoneNumber preferredCallbackTime preferredTimezone followUpStatus callStatus activeScheduleToken callAttempts followUpNotes followUpHistory updatedAt'
      )
      .lean();

    const upcomingRaw: Array<any> = [];
    const seenKeys = new Set<string>();

    for (const lead of scheduledLeads as any[]) {
      const leadId = String(lead._id);
      const first = (lead.firstName || 'Author').trim();
      const last = (lead.lastName || '').trim();
      const leadLabel = `${first}${last ? ` ${last}` : ''}`;

      const history: any[] = Array.isArray(lead.followUpHistory) ? lead.followUpHistory : [];
      const activeEntry =
        history.find(
          (h) =>
            lead.activeScheduleToken &&
            h.scheduleToken === lead.activeScheduleToken &&
            ['scheduled', 'dialing'].includes(h.status)
        ) ||
        [...history]
          .reverse()
          .find((h) => ['scheduled', 'dialing'].includes(h.status));

      const hasLeadLevelSchedule =
        ['callback_requested', 'auto_retry_scheduled'].includes(lead.followUpStatus) ||
        lead.callStatus === 'scheduled';

      if (!activeEntry && !hasLeadLevelSchedule) continue;

      const token = activeEntry?.scheduleToken || lead.activeScheduleToken || `lead_${leadId}`;
      const dedupeKey = `${leadId}:${token}`;
      if (seenKeys.has(dedupeKey)) continue;
      seenKeys.add(dedupeKey);

      const rawScheduledFor = activeEntry?.scheduledFor || lead.preferredCallbackTime || null;
      const parsedDate = rawScheduledFor ? new Date(rawScheduledFor) : null;
      const hasValidDate = Boolean(parsedDate && !Number.isNaN(parsedDate.getTime()));
      const scheduledForIso = hasValidDate ? parsedDate!.toISOString() : null;
      const sortMs = hasValidDate ? parsedDate!.getTime() : Number.MAX_SAFE_INTEGER;
      const isOverdue = hasValidDate ? parsedDate!.getTime() < nowMs : false;

      const triggerSource =
        activeEntry?.triggerSource ||
        (lead.followUpStatus === 'auto_retry_scheduled'
          ? 'failed_call_3h_retry'
          : 'scheduled_callback');

      const scheduleType: 'auto_retry_3h' | 'callback_requested' | 'scheduled_call' =
        lead.followUpStatus === 'auto_retry_scheduled' ||
          String(token).startsWith('retry3h_') ||
          /retry/i.test(String(triggerSource))
          ? 'auto_retry_3h'
          : lead.followUpStatus === 'callback_requested'
            ? 'callback_requested'
            : 'scheduled_call';

      upcomingRaw.push({
        leadId,
        leadLabel,
        phoneNumber: lead.phoneNumber || '',
        preferredTimezone: lead.preferredTimezone || null,
        scheduleType,
        status: activeEntry?.status || (lead.callStatus === 'in_progress' ? 'dialing' : 'scheduled'),
        attemptNumber: Number(lead.callAttempts || 0),
        triggerSource,
        inngestEventId: activeEntry?.inngestEventId || null,
        scheduleToken: token,
        scheduledFor: scheduledForIso,
        requestedTimeText: activeEntry?.requestedTimeText || null,
        notes: lead.followUpNotes || null,
        isOverdue,
        _sortMs: sortMs,
      });
    }

    upcomingRaw.sort((a, b) => a._sortMs - b._sortMs);
    for (const item of upcomingRaw.slice(0, 50)) {
      const { _sortMs, ...clean } = item;
      upcomingScheduledEvents.push(clean);
    }

    // 3B. Recent historical executions
    const leads = await Lead.find({ 'followUpHistory.0': { $exists: true } })
      .sort({ updatedAt: -1 })
      .limit(25)
      .select('firstName lastName followUpHistory')
      .lean();

    const flattened: Array<any> = [];
    for (const lead of leads as any[]) {
      const first = (lead.firstName || 'Author').trim();
      const lastInitial = lead.lastName ? `${String(lead.lastName).trim().charAt(0)}.` : '';
      const leadLabel = `${first}${lastInitial ? ` ${lastInitial}` : ''}`;

      for (const entry of lead.followUpHistory || []) {
        if (entry.status === 'scheduled') summaryCounts.scheduledCount++;
        else if (entry.status === 'dialing') summaryCounts.dialingCount++;
        else if (entry.status === 'completed') summaryCounts.completedCount++;
        else if (entry.status === 'failed') summaryCounts.failedCount++;

        flattened.push({
          leadId: String(lead._id),
          leadLabel,
          scheduleToken: entry.scheduleToken || '',
          status: entry.status || 'unknown',
          triggerSource: entry.triggerSource || 'inngest',
          inngestEventId: entry.inngestEventId || null,
          scheduledFor: entry.scheduledFor || null,
          scheduledAt: entry.scheduledAt ? new Date(entry.scheduledAt).toISOString() : null,
          completedAt: entry.completedAt ? new Date(entry.completedAt).toISOString() : null,
          errorReason: entry.errorReason || null,
          _sortMs: new Date(entry.scheduledAt || entry.completedAt || 0).getTime(),
        });
      }
    }

    summaryCounts.scheduledCount = Math.max(
      summaryCounts.scheduledCount,
      upcomingScheduledEvents.filter((e) => e.status === 'scheduled').length
    );
    summaryCounts.dialingCount = Math.max(
      summaryCounts.dialingCount,
      upcomingScheduledEvents.filter((e) => e.status === 'dialing').length
    );

    flattened.sort((a, b) => b._sortMs - a._sortMs);
    for (const item of flattened.slice(0, 15)) {
      const { _sortMs, ...clean } = item;
      recentJobs.push(clean);
    }
  } catch (dbErr) {
    console.warn('[InngestHealth] DB read skipped:', dbErr);
  }

  const healthy =
    mode === 'cloud'
      ? handlerReachable && hasEventKey && hasSigningKey
      : handlerReachable && devServerProbe.reachable;

  return {
    success: true,
    healthy,
    mode,
    checkedAt,
    dbConnected,
    serveEndpoint: {
      reachable: handlerReachable,
      status: handlerStatus,
      latencyMs: handlerLatencyMs,
      url: '/api/inngest',
      error: handlerError,
      sdkFunctionCount: sdkMetadata?.function_count ?? REGISTERED_INNGEST_FUNCTIONS.length,
    },
    devServer: devServerProbe,
    envConfig: {
      hasEventKey,
      hasSigningKey,
      baseUrl: envBaseUrl || null,
      isDev: isDevConfigured,
      appId: 'elevenlabs-voiceagent',
    },
    functions: REGISTERED_INNGEST_FUNCTIONS,
    jobSummary: summaryCounts,
    upcomingScheduledEvents,
    recentJobs,
  };
}

