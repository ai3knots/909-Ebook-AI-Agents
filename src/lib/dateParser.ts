import { createGeminiModel } from '@/lib/ai/gemini';
import { z } from 'zod';
import { getTimezoneFromPhone } from '@/lib/areaCodeTimezoneConfig';

export { getTimezoneFromPhone };

const ParsedScheduleSchema = z.object({
  isRelative: z.boolean().describe('True if user asked for a relative delay like "in 10 minutes" or "after an hour"'),
  delayMinutes: z.number().nullable().describe('Number of minutes delay if relative, or null'),
  targetDate: z.string().nullable().describe('Target calendar date in YYYY-MM-DD format based on current server time, or null if relative delay'),
  targetTime: z.string().nullable().describe('Target 24h clock time in HH:mm format (e.g. "15:00" for 3 PM), or null if relative delay'),
  specifiedTimezone: z.string().nullable().describe('Timezone specified by user like "EST", "PST", "CST", or null if not stated'),
  humanConfirmationSummary: z.string().describe('Clear confirmation sentence e.g. "Tomorrow at 3:00 PM EST" or "10 minutes from now"'),
});

export interface ScheduleParseResult {
  success: boolean;
  isRelative: boolean;
  delayMinutes?: number;
  scheduledIso?: string;
  resolvedTimezone: string;
  humanSummary: string;
}

/**
 * Resolves US timezone offset hours (standard EST=5, CST=6, MST=7, PST=8),
 * giving explicit user/tool timezone wording priority over phone area-code fallback.
 */
function resolveUsTimezoneOffsetHours(explicitTzText: string, fallbackIanaTz?: string): { offsetHours: number; tzAbbrev: string } {
  const resolveFromUpper = (upper: string): { offsetHours: number; tzAbbrev: string } | null => {
    if (!upper.trim()) return null;
    if (upper.includes('KARACHI') || upper.includes('PAKISTAN') || /\bPKT\b/.test(upper)) {
      return { offsetHours: -5, tzAbbrev: 'PKT' };
    }
    if (/\b(?:UTC|GMT)\b/.test(upper)) {
      return { offsetHours: 0, tzAbbrev: 'UTC' };
    }
    if (
      upper.includes('LOS_ANGELES') ||
      upper.includes('PACIFIC') ||
      upper.includes('WESTERN') ||
      /\b(?:PST|PDT|PT)\b/.test(upper)
    ) {
      return { offsetHours: 8, tzAbbrev: 'PST' };
    }
    if (
      upper.includes('DENVER') ||
      upper.includes('PHOENIX') ||
      upper.includes('MOUNTAIN') ||
      /\b(?:MST|MDT|MT)\b/.test(upper)
    ) {
      return { offsetHours: 7, tzAbbrev: 'MST' };
    }
    if (
      upper.includes('CHICAGO') ||
      upper.includes('CENTRAL') ||
      /\b(?:CST|CDT|CT)\b/.test(upper)
    ) {
      return { offsetHours: 6, tzAbbrev: 'CST' };
    }
    if (
      upper.includes('NEW_YORK') ||
      upper.includes('EASTERN') ||
      /\b(?:EST|EDT|ET)\b/.test(upper)
    ) {
      return { offsetHours: 5, tzAbbrev: 'EST' };
    }
    return null;
  };

  return (
    resolveFromUpper(explicitTzText.toUpperCase()) ||
    resolveFromUpper((fallbackIanaTz || '').toUpperCase()) || { offsetHours: 5, tzAbbrev: 'EST' }
  );
}

/**
 * Stage 2 Deterministic Manual Resolver:
 * Robust regex-based fallback if Gemini API is offline, rate-limited, or fails.
 */
export function resolveScheduleDeterministically(
  userText: string,
  userPhone?: string,
  fallbackTimezone?: string
): ScheduleParseResult {
  const areaTz = getTimezoneFromPhone(userPhone);
  const resolvedTz = fallbackTimezone || areaTz;
  const now = new Date();
  const lower = (userText || '').toLowerCase().trim();

  // 1. Relative delays (Stage 2 fallback if Gemini API is unavailable): "2 minutes", "in 5 mins", "after 10 minutes", "in an hour"
  const relMatch =
    lower.match(/(?:in|after|within)?\s*(\d+)\s*(?:min|mins|minute|minutes|hr|hrs|hour|hours)\b/i);
  if (relMatch && !/\b\d{1,2}:\d{2}\b|\b(?:am|pm)\b/i.test(lower)) {
    let mins = parseInt(relMatch[1], 10);
    if (/hr|hour/i.test(relMatch[0])) mins *= 60;
    const target = new Date(now.getTime() + mins * 60 * 1000);
    return {
      success: true,
      isRelative: true,
      delayMinutes: mins,
      scheduledIso: target.toISOString(),
      resolvedTimezone: resolvedTz,
      humanSummary: `${mins} minute${mins === 1 ? '' : 's'} from now`,
    };
  }

  // 2. Day calculation
  let dayOffset = 0;
  if (lower.includes('tomorrow')) {
    dayOffset = 1;
  } else {
    const days = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
    const currentDay = now.getDay();
    for (let i = 0; i < days.length; i++) {
      if (lower.includes(days[i])) {
        let diff = i - currentDay;
        if (diff <= 0) diff += 7; // Next occurrence
        dayOffset = diff;
        break;
      }
    }
  }

  // 3. Hour calculation
  let targetHour = 14; // Default afternoon 2 PM
  let targetMinute = 0;

  // Explicit time match like "9:30 am", "10 am", "3 pm", "After 3:30", "15:00"
  const timeMatch = lower.match(/\b(\d{1,2})(?::(\d{2}))?\s*(am|pm)?\b/i);
  const isMorningMention = lower.includes('morning');
  const isAfternoonMention = lower.includes('afternoon');
  const isEveningMention = lower.includes('evening') || lower.includes('tonight');
  const isNoonMention = lower.includes('noon') || lower.includes('midday');

  if (timeMatch && timeMatch[3]) {
    let h = parseInt(timeMatch[1], 10);
    const m = timeMatch[2] ? parseInt(timeMatch[2], 10) : 0;
    const isPm = timeMatch[3].toLowerCase() === 'pm';
    if (isPm && h < 12) h += 12;
    if (!isPm && h === 12) h = 0;
    targetHour = h;
    targetMinute = m;
  } else if (timeMatch && timeMatch[2]) {
    let h = parseInt(timeMatch[1], 10);
    const m = parseInt(timeMatch[2], 10);
    // Unspecified AM/PM during business hours (e.g. "After 3:30") defaults 1:00–7:59 to PM unless morning stated
    if (!isMorningMention && h >= 1 && h <= 7) h += 12;
    if ((isAfternoonMention || isEveningMention) && h < 12) h += 12;
    targetHour = h;
    targetMinute = m;
  } else if (isMorningMention) {
    targetHour = 9; // 9:00 AM
    targetMinute = 0;
  } else if (isAfternoonMention) {
    targetHour = 14; // 2:00 PM
    targetMinute = 0;
  } else if (isEveningMention) {
    targetHour = 18; // 6:00 PM
    targetMinute = 0;
  } else if (isNoonMention) {
    targetHour = 12; // 12:00 PM
    targetMinute = 0;
  }

  // 4. Calculate UTC Date matching client timezone
  const { offsetHours, tzAbbrev } = resolveUsTimezoneOffsetHours(`${fallbackTimezone || ''} ${userText || ''}`, areaTz);

  const targetDate = new Date(now);
  targetDate.setDate(targetDate.getDate() + dayOffset);
  const year = targetDate.getUTCFullYear();
  const month = targetDate.getUTCMonth();
  const date = targetDate.getUTCDate();

  const utcDate = new Date(Date.UTC(year, month, date, targetHour + offsetHours, targetMinute, 0));

  const hour12 = targetHour % 12 || 12;
  const ampm = targetHour >= 12 ? 'PM' : 'AM';
  const minPad = targetMinute.toString().padStart(2, '0');
  const dayName = dayOffset === 1 ? 'Tomorrow' : dayOffset === 0 ? 'Today' : `in ${dayOffset} days`;
  const humanSummary = `${dayName} at ${hour12}:${minPad} ${ampm} (${tzAbbrev})`;

  return {
    success: true,
    isRelative: false,
    scheduledIso: utcDate.toISOString(),
    resolvedTimezone: tzAbbrev || resolvedTz,
    humanSummary,
  };
}

/**
 * Parses user schedule requests using Gemini AI with current server time anchor.
 * Automatically falls back to deterministic manual resolution on error.
 */
export async function parseScheduleRequest(
  userText: string,
  userPhone?: string,
  fallbackTimezone?: string
): Promise<ScheduleParseResult> {
  const now = new Date();
  const currentIso = now.toISOString();
  const currentDayName = now.toLocaleDateString('en-US', { weekday: 'long' });
  const currentDateStr = now.toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });
  const currentTimeStr = now.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true });

  const resolvedFallbackTz = fallbackTimezone || getTimezoneFromPhone(userPhone);

  const model = createGeminiModel({
    model: 'gemini-flash-latest',
    temperature: 0,
  }).withStructuredOutput(ParsedScheduleSchema);

  const prompt = `You are a precision schedule parser for an automated call booking assistant.
CURRENT SERVER REFERENCE TIME:
- ISO: ${currentIso}
- Day: ${currentDayName}
- Date: ${currentDateStr}
- Time: ${currentTimeStr}
- Default Timezone if unstated: ${resolvedFallbackTz}

Analyze the user's scheduling request:
"${userText}"

Rules:
1. If the user asked for ANY relative duration or delay from now (e.g. "2 minutes", "give call me 2 minutes", "call me 5 minutes", "after 5 minutes", "in 10 mins", "within 10 minutes", "in an hour", "half an hour", "after 30 minutes") — even if a timezone like EST/PST is mentioned alongside or in Default Timezone:
   - Set isRelative = true
   - Set delayMinutes to the exact positive integer number of minutes (e.g., 2, 5, 10, 30, 60; "half an hour" = 30)
   - targetDate and targetTime MUST be null
   - Set humanConfirmationSummary to e.g. "in 2 minutes" / "in 5 minutes" / "in 10 minutes"
2. ONLY if the user asked for a specific calendar day or clock time ("tomorrow at 3 PM", "tomorrow", "tomorrow morning", "Friday at 2 PM", "in the morning", "3:30 PM"):
   - Set isRelative = false
   - Set delayMinutes = null
   - Calculate targetDate in YYYY-MM-DD relative to CURRENT SERVER DATE (${currentDateStr}). For "tomorrow", it is the day after current day.
   - Specific time mapping defaults:
     * If user said "morning" or "tomorrow morning" or "in the morning", default targetTime to "09:00" (9:00 AM).
     * If user said "afternoon" or "tomorrow afternoon", default targetTime to "14:00" (2:00 PM).
     * If user said "evening" or "tomorrow evening" or "tonight", default targetTime to "18:00" (6:00 PM).
     * If user said "noon" or "midday", default targetTime to "12:00" (12:00 PM).
     * If user only said "tomorrow" without specifying morning or afternoon or an hour, default targetTime to "14:00" (2:00 PM).
     * If user gave an explicit hour, format targetTime as HH:mm in 24h format (if AM/PM is omitted like "After 3:30" for a business call, treat hours 1-7 as PM, e.g. "15:30").
   - Extract specifiedTimezone if mentioned (e.g. EST, CST, MST, PST, PKT, UTC, ET, CT, PT, MT; map "Western time" or "Pacific" to "PST", "Eastern" to "EST", "Central" to "CST", "Mountain" to "MST", "Pakistan" or "PKT" to "PKT").
3. Produce a human-friendly confirmation string (e.g. "Tomorrow morning at 9:00 AM EST" or "in 5 minutes").`;

  try {
    const result = await model.invoke(prompt);

    if (result.isRelative && result.delayMinutes && result.delayMinutes > 0) {
      const cleanMins = Math.max(1, Math.round(result.delayMinutes));
      const scheduledDate = new Date(Date.now() + cleanMins * 60 * 1000);
      return {
        success: true,
        isRelative: true,
        delayMinutes: cleanMins,
        scheduledIso: scheduledDate.toISOString(),
        resolvedTimezone: resolvedFallbackTz,
        humanSummary: result.humanConfirmationSummary || `in ${cleanMins} minute${cleanMins === 1 ? '' : 's'}`,
      };
    }

    // Absolute date/time handling
    const targetDateStr = result.targetDate || now.toISOString().slice(0, 10);
    const targetTimeStr = result.targetTime || '14:00';
    const explicitTzInput = `${result.specifiedTimezone || ''} ${fallbackTimezone || ''} ${userText || ''}`;
    const { offsetHours, tzAbbrev } = resolveUsTimezoneOffsetHours(explicitTzInput, getTimezoneFromPhone(userPhone));

    const [year, month, day] = targetDateStr.split('-').map(Number);
    const [hours, minutes] = targetTimeStr.split(':').map(Number);

    // Construct UTC Date
    const utcDate = new Date(Date.UTC(year, month - 1, day, hours + offsetHours, minutes, 0));

    return {
      success: true,
      isRelative: false,
      scheduledIso: utcDate.toISOString(),
      resolvedTimezone: result.specifiedTimezone || tzAbbrev || resolvedFallbackTz,
      humanSummary: result.humanConfirmationSummary || `${targetDateStr} at ${targetTimeStr} (${result.specifiedTimezone || tzAbbrev || resolvedFallbackTz})`,
    };
  } catch (error: any) {
    console.warn('⚠️ [DateParser] Gemini parsing failed or timed out, executing Stage 2 Deterministic Fallback:', error.message);
    // Stage 2 Deterministic Manual Fallback
    return resolveScheduleDeterministically(userText, userPhone, resolvedFallbackTz);
  }
}
