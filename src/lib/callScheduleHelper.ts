/**
 * Client-safe helper for schedule formatting, Pakistan Standard Time (PKT)
 * conversion, live countdown calculations, and lead context parsing.
 */
import { getTimezoneFromPhone } from '@/lib/areaCodeTimezoneConfig';

export { getTimezoneFromPhone };

export function parseTargetDate(
  timeStr?: string,
  updatedAtStr?: string,
  delayMinutes?: number,
  phone?: string
): Date | null {
  if (!timeStr && !delayMinutes) return null;

  // 1. Try parsing timeStr directly as ISO or standard date
  if (timeStr) {
    const directDate = new Date(timeStr);
    if (!Number.isNaN(directDate.getTime())) {
      return directDate;
    }
  }

  // 2. Relative time offset from updatedAt
  if (updatedAtStr) {
    const baseTime = new Date(updatedAtStr).getTime();
    if (!Number.isNaN(baseTime)) {
      let mins = delayMinutes;
      if (!mins && timeStr) {
        const match = timeStr.match(/\b(\d+)\s*(?:min|minute)/i);
        if (match) mins = parseInt(match[1], 10);
      }
      if (mins) {
        return new Date(baseTime + mins * 60 * 1000);
      }
    }
  }

  // 3. Fallback: Parse natural language (e.g. "Tomorrow morning", "Mornings (Pacific Time)")
  if (timeStr && typeof timeStr === 'string') {
    const lower = timeStr.toLowerCase().trim();
    const baseDate = updatedAtStr ? new Date(updatedAtStr) : new Date();
    const validBase = !Number.isNaN(baseDate.getTime()) ? baseDate : new Date();

    if (
      /(?:tomorrow|morning|afternoon|evening|tonight|noon|monday|tuesday|wednesday|thursday|friday|saturday|sunday|\b\d{1,2}(?::\d{2})?\s*(?:am|pm)\b)/i.test(
        lower
      )
    ) {
      let dayOffset = 0;
      if (lower.includes('tomorrow')) {
        dayOffset = 1;
      } else {
        const days = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
        const currentDay = validBase.getDay();
        for (let i = 0; i < days.length; i++) {
          if (lower.includes(days[i])) {
            let diff = i - currentDay;
            if (diff <= 0) diff += 7;
            dayOffset = diff;
            break;
          }
        }
      }

      let targetHour = 14; // Default afternoon 2 PM
      let targetMinute = 0;

      const timeMatch = lower.match(/\b(\d{1,2})(?::(\d{2}))?\s*(am|pm)?\b/i);
      if (timeMatch && timeMatch[3]) {
        let h = parseInt(timeMatch[1], 10);
        const m = timeMatch[2] ? parseInt(timeMatch[2], 10) : 0;
        const isPm = timeMatch[3].toLowerCase() === 'pm';
        if (isPm && h < 12) h += 12;
        if (!isPm && h === 12) h = 0;
        targetHour = h;
        targetMinute = m;
      } else if (lower.includes('morning')) {
        targetHour = 9; // 9:00 AM
      } else if (lower.includes('afternoon')) {
        targetHour = 14; // 2:00 PM
      } else if (lower.includes('evening') || lower.includes('tonight')) {
        targetHour = 18; // 6:00 PM
      } else if (lower.includes('noon')) {
        targetHour = 12; // 12:00 PM
      }

      const clientTz = getTimezoneFromPhone(phone);
      let offsetHours = 5;
      const upperTz = clientTz.toUpperCase();
      if (upperTz.includes('NEW_YORK') || upperTz.includes('EASTERN') || upperTz.includes('EST')) {
        offsetHours = 5;
      } else if (upperTz.includes('CHICAGO') || upperTz.includes('CENTRAL') || upperTz.includes('CST')) {
        offsetHours = 6;
      } else if (
        upperTz.includes('DENVER') ||
        upperTz.includes('MOUNTAIN') ||
        upperTz.includes('MST') ||
        upperTz.includes('PHOENIX')
      ) {
        offsetHours = 7;
      } else if (upperTz.includes('LOS_ANGELES') || upperTz.includes('PACIFIC') || upperTz.includes('PST')) {
        offsetHours = 8;
      }

      const targetDate = new Date(validBase);
      targetDate.setDate(targetDate.getDate() + dayOffset);
      const year = targetDate.getUTCFullYear();
      const month = targetDate.getUTCMonth();
      const date = targetDate.getUTCDate();

      return new Date(Date.UTC(year, month, date, targetHour + offsetHours, targetMinute, 0));
    }
  }

  return null;
}

export function formatPakistanTime(date: Date | null): string {
  if (!date || Number.isNaN(date.getTime())) return 'Schedule time pending';
  return (
    date.toLocaleString('en-US', {
      timeZone: 'Asia/Karachi',
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    }) + ' PKT'
  );
}

export interface ClientTimezoneInfo {
  ianaTz: string;
  abbrev: string;
  isDifferentFromEst: boolean;
}

export const RESCHEDULE_TIMEZONE_OPTIONS = [
  { value: 'EST', label: 'US Eastern (EST / EDT)', ianaTz: 'America/New_York' },
  { value: 'CST', label: 'US Central (CST / CDT)', ianaTz: 'America/Chicago' },
  { value: 'MST', label: 'US Mountain (MST / MDT)', ianaTz: 'America/Denver' },
  { value: 'PST', label: 'US Pacific (PST / PDT)', ianaTz: 'America/Los_Angeles' },
  { value: 'PKT', label: 'Pakistan Time (PKT, UTC+5)', ianaTz: 'Asia/Karachi' },
  { value: 'UTC', label: 'UTC', ianaTz: 'UTC' },
] as const;

export function resolveRescheduleTimezoneIana(tzCode?: string): { abbrev: string; ianaTz: string } {
  const upper = (tzCode || 'EST').trim().toUpperCase();
  const hit = RESCHEDULE_TIMEZONE_OPTIONS.find((opt) => opt.value === upper);
  if (hit) return { abbrev: hit.value, ianaTz: hit.ianaTz };
  if (/KARACHI|PAKISTAN|PKT/.test(upper)) return { abbrev: 'PKT', ianaTz: 'Asia/Karachi' };
  if (/LOS_ANGELES|PACIFIC|PST|PDT/.test(upper)) return { abbrev: 'PST', ianaTz: 'America/Los_Angeles' };
  if (/DENVER|PHOENIX|MOUNTAIN|MST|MDT/.test(upper)) return { abbrev: 'MST', ianaTz: 'America/Denver' };
  if (/CHICAGO|CENTRAL|CST|CDT/.test(upper)) return { abbrev: 'CST', ianaTz: 'America/Chicago' };
  if (/UTC|GMT/.test(upper)) return { abbrev: 'UTC', ianaTz: 'UTC' };
  return { abbrev: 'EST', ianaTz: 'America/New_York' };
}

/**
 * Converts a naive `YYYY-MM-DDTHH:mm` wall-clock string interpreted in `timezoneAbbrev`
 * into an exact UTC ISO string (`...Z`), independent of browser or server OS timezone.
 */
export function zonedLocalDateTimeToUtcIso(localDateTimeStr: string, timezoneAbbrev = 'EST'): string | null {
  const match = (localDateTimeStr || '')
    .trim()
    .match(/^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?$/);
  if (!match) return null;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = Number(match[4]);
  const minute = Number(match[5]);
  const second = Number(match[6] || 0);

  const { ianaTz } = resolveRescheduleTimezoneIana(timezoneAbbrev);
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone: ianaTz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  });

  const getShownAsUtcMs = (utcCandidateMs: number) => {
    const parts = formatter.formatToParts(new Date(utcCandidateMs));
    const map: Record<string, number> = {};
    for (const p of parts) {
      if (p.type !== 'literal') map[p.type] = Number(p.value);
    }
    return Date.UTC(map.year, (map.month || 1) - 1, map.day || 1, map.hour || 0, map.minute || 0, map.second || 0);
  };

  const targetWallMs = Date.UTC(year, month - 1, day, hour, minute, second);
  const guessOffset = getShownAsUtcMs(targetWallMs) - targetWallMs;
  let utcMs = targetWallMs - guessOffset;
  // Refine once around DST transition boundaries
  const residual = getShownAsUtcMs(utcMs) - targetWallMs;
  utcMs -= residual;

  return new Date(utcMs).toISOString();
}

export function formatDateInTimezone(date: Date | null, timezoneAbbrev = 'EST'): string {
  if (!date || Number.isNaN(date.getTime())) return '—';
  const { abbrev, ianaTz } = resolveRescheduleTimezoneIana(timezoneAbbrev);
  return (
    date.toLocaleString('en-US', {
      timeZone: ianaTz,
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    }) + ` ${abbrev}`
  );
}

function matchExplicitClientTimezone(text?: string): ClientTimezoneInfo | null {
  if (!text) return null;
  if (/\b(?:PKT|Pakistan)\b/i.test(text) || /Asia\/Karachi/i.test(text)) {
    return { ianaTz: 'Asia/Karachi', abbrev: 'PKT', isDifferentFromEst: true };
  }
  if (/\b(?:UTC|GMT)\b/i.test(text)) {
    return { ianaTz: 'UTC', abbrev: 'UTC', isDifferentFromEst: true };
  }
  if (/\b(?:PST|PDT|PT|Pacific|Western)\b/i.test(text) || /Los_Angeles/i.test(text)) {
    return { ianaTz: 'America/Los_Angeles', abbrev: 'PST', isDifferentFromEst: true };
  }
  if (/\b(?:MST|MDT|MT|Mountain)\b/i.test(text) || /(?:Denver|Phoenix)/i.test(text)) {
    return { ianaTz: 'America/Denver', abbrev: 'MST', isDifferentFromEst: true };
  }
  if (/\b(?:CST|CDT|CT|Central)\b/i.test(text) || /Chicago/i.test(text)) {
    return { ianaTz: 'America/Chicago', abbrev: 'CST', isDifferentFromEst: true };
  }
  if (/\b(?:EST|EDT|ET|Eastern)\b/i.test(text) || /New_York/i.test(text)) {
    return { ianaTz: 'America/New_York', abbrev: 'EST', isDifferentFromEst: false };
  }
  return null;
}

export function resolveClientTimezoneInfo(
  preferredTimezone?: string,
  contextStr?: string,
  rawTimeStr?: string,
  phone?: string
): ClientTimezoneInfo {
  const fromPreferred = matchExplicitClientTimezone(preferredTimezone);
  if (fromPreferred) return fromPreferred;

  if (contextStr) {
    const schedMatch = contextStr.match(/Scheduled (?:callback|HUMAN consultation[^.\n]*) for ([^\n]+)/i);
    const fromContext = matchExplicitClientTimezone(schedMatch?.[1] || '');
    if (fromContext) return fromContext;
  }

  const fromRaw = matchExplicitClientTimezone(rawTimeStr);
  if (fromRaw) return fromRaw;

  const phoneTz = getTimezoneFromPhone(phone);
  return matchExplicitClientTimezone(phoneTz) || { ianaTz: 'America/New_York', abbrev: 'EST', isDifferentFromEst: false };
}

export function formatUsEasternTime(date: Date | null): string {
  if (!date || Number.isNaN(date.getTime())) return 'Schedule time pending';
  return (
    date.toLocaleString('en-US', {
      timeZone: 'America/New_York',
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    }) + ' EST'
  );
}

export function formatAuthorLocalTime(
  date: Date | null,
  phone?: string,
  preferredTimezone?: string,
  contextStr?: string
): string {
  if (!date || Number.isNaN(date.getTime())) return '';
  const tzInfo = resolveClientTimezoneInfo(preferredTimezone, contextStr, undefined, phone);
  return (
    date.toLocaleString('en-US', {
      timeZone: tzInfo.ianaTz,
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    }) + ` ${tzInfo.abbrev}`
  );
}

export interface FormattedCallbackDisplay {
  hasSchedule: boolean;
  estText: string;
  clientText: string | null;
  combinedText: string;
  clientTzAbbrev: string;
  isDifferentFromEst: boolean;
  targetDateIso?: string | null;
  isPast?: boolean;
}

export function formatCallbackDisplay(input: {
  preferredCallbackTime?: string;
  preferredTimezone?: string;
  context?: string;
  phoneNumber?: string;
  updatedAt?: string;
  callDelayMinutes?: number;
}): FormattedCallbackDisplay {
  const raw = (input.preferredCallbackTime || '').trim();
  const targetDate = parseTargetDate(raw || undefined, input.updatedAt, input.callDelayMinutes, input.phoneNumber);

  if (!targetDate || Number.isNaN(targetDate.getTime())) {
    const fallback = raw || 'None scheduled';
    return {
      hasSchedule: Boolean(raw),
      estText: fallback,
      clientText: null,
      combinedText: fallback,
      clientTzAbbrev: 'EST',
      isDifferentFromEst: false,
      targetDateIso: null,
      isPast: false,
    };
  }

  // Treat any scheduled slot more than 5 minutes in the past as already passed
  const isPast = targetDate.getTime() < Date.now() - 5 * 60 * 1000;
  const targetDateIso = targetDate.toISOString();
  const estText = formatUsEasternTime(targetDate);
  const tzInfo = resolveClientTimezoneInfo(input.preferredTimezone, input.context, raw, input.phoneNumber);

  if (tzInfo.isDifferentFromEst) {
    const clientTimeOnly =
      targetDate.toLocaleString('en-US', {
        timeZone: tzInfo.ianaTz,
        hour: 'numeric',
        minute: '2-digit',
        hour12: true,
      }) + ` ${tzInfo.abbrev}`;
    return {
      hasSchedule: true,
      estText,
      clientText: `Client: ${clientTimeOnly}`,
      combinedText: `${estText} (Client: ${clientTimeOnly})`,
      clientTzAbbrev: tzInfo.abbrev,
      isDifferentFromEst: true,
      targetDateIso,
      isPast,
    };
  }

  return {
    hasSchedule: true,
    estText,
    clientText: null,
    combinedText: estText,
    clientTzAbbrev: tzInfo.abbrev,
    isDifferentFromEst: false,
    targetDateIso,
    isPast,
  };
}

export interface LiveCountdownResult {
  text: string;
  badgeClass: string;
  isPast: boolean;
  isDueNow: boolean;
  isOverdue: boolean;
  diffMs: number;
}

export function getLiveCountdownInfo(
  targetDate: Date | null,
  nowMs: number = Date.now(),
  fallbackLabel?: string
): LiveCountdownResult {
  if (!targetDate || Number.isNaN(targetDate.getTime())) {
    return {
      text: fallbackLabel || 'Schedule Pending',
      badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
      isPast: false,
      isDueNow: false,
      isOverdue: false,
      diffMs: 0,
    };
  }

  const diffMs = targetDate.getTime() - nowMs;
  const isPast = diffMs < 0;
  const absDiffSeconds = Math.floor(Math.abs(diffMs) / 1000);
  const absDiffMinutes = Math.floor(absDiffSeconds / 60);

  // Due right now (-2 minutes to +60 seconds)
  if (diffMs <= 60000 && diffMs >= -120000) {
    return {
      text: '⚡ Due NOW / Ready to Dial',
      badgeClass: 'bg-emerald-500 text-white font-extrabold animate-pulse border-emerald-600 shadow-sm shadow-emerald-500/30',
      isPast,
      isDueNow: true,
      isOverdue: false,
      diffMs,
    };
  }

  // Overdue (more than 2 minutes in the past)
  if (diffMs < -120000) {
    const hours = Math.floor(absDiffMinutes / 60);
    const mins = absDiffMinutes % 60;
    const timeLabel = hours > 0 ? `${hours}h ${mins}m` : `${mins}m`;
    return {
      text: `⚠️ Overdue by ${timeLabel}`,
      badgeClass: 'bg-red-50 text-red-700 font-extrabold border-red-300',
      isPast: true,
      isDueNow: false,
      isOverdue: true,
      diffMs,
    };
  }

  // Upcoming
  const totalMins = absDiffMinutes;
  const days = Math.floor(totalMins / 1440);
  const hours = Math.floor((totalMins % 1440) / 60);
  const mins = totalMins % 60;
  const secs = absDiffSeconds % 60;

  let countdownStr = '';
  if (days > 0) countdownStr = `${days}d ${hours}h`;
  else if (hours > 0) countdownStr = `${hours}h ${mins}m`;
  else countdownStr = `${mins}m ${secs}s`;

  return {
    text: `⏳ In ${countdownStr}`,
    badgeClass: 'bg-sky-50 text-sky-800 font-extrabold border-sky-300',
    isPast: false,
    isDueNow: false,
    isOverdue: false,
    diffMs,
  };
}

export interface ParsedLeadContext {
  objective: string;
  requirements?: string;
  transcriptTurns: Array<{ speaker: string; text: string }>;
  rawTranscript?: string;
}

export function parseLeadContext(rawContext?: string): ParsedLeadContext {
  if (!rawContext) {
    return { objective: 'General book publishing consultation', transcriptTurns: [] };
  }

  const transcriptSplit = rawContext.split(/\[(?:Live Chat Conversation|Conversation Transcript)\]:\s*/i);
  const notesPart = transcriptSplit[0] || '';
  const transcriptPart = transcriptSplit[1] || '';

  const cleanObjective = notesPart
    .replace(/^\[Call Objective \/ Notes\]:\s*/i, '')
    .trim();

  let objective = cleanObjective;
  let requirements: string | undefined = undefined;

  // Extract explicit Requirements: ... if present
  const reqMatch = cleanObjective.match(/Requirements:\s*([^|]+)(?:\|\s*(.*))?$/i);
  if (reqMatch) {
    requirements = reqMatch[1].trim();
    if (reqMatch[2]) {
      objective = reqMatch[2].trim();
    }
  }

  // Parse speaker turns
  const transcriptTurns: Array<{ speaker: string; text: string }> = [];
  if (transcriptPart) {
    const turnRegex = /(Advisor|Author(?:\s*\([^)]*\))?|User|Visitor):\s*([\s\S]*?)(?=(?:Advisor|Author(?:\s*\([^)]*\))?|User|Visitor):|$)/gi;
    let match;
    while ((match = turnRegex.exec(transcriptPart)) !== null) {
      transcriptTurns.push({
        speaker: match[1].trim(),
        text: match[2].trim(),
      });
    }
  }

  return {
    objective: objective || 'General book publishing consultation',
    requirements,
    transcriptTurns,
    rawTranscript: transcriptPart,
  };
}

