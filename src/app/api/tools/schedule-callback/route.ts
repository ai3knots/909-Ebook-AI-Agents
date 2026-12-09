import { NextRequest, NextResponse } from 'next/server';
import { isToolRequestAuthorized, toolUnauthorizedResponse } from '@/lib/toolAuth';
import { getErrorMessage } from '@/lib/shared';
import { parseScheduleCallbackBody, scheduleCallback } from '@/services/followUp/scheduleCallback.service';

export const dynamic = 'force-dynamic';

/**
 * Voice-agent tool `schedule_callback` ("call me in 10 minutes", "tomorrow at 3 PM", "I'm busy").
 * Server-to-server from ElevenLabs only, so no CORS; requires the shared X-Tool-Secret header.
 */
export async function POST(request: NextRequest) {
  if (!isToolRequestAuthorized(request)) return toolUnauthorizedResponse();
  try {
    const input = parseScheduleCallbackBody(await request.json().catch(() => ({})));
    const result = await scheduleCallback(input);
    console.log(
      `📅 [ScheduleCallback Tool] conv=${input.conversationId || 'n/a'} success=${result.success} ${result.scheduled_time || result.error || ''}`
    );
    // 200 even when the lead is unknown so the agent can read `message` and ask for the number.
    return NextResponse.json(result);
  } catch (error) {
    console.error('❌ [ScheduleCallback Tool] Error:', error);
    return NextResponse.json({ success: false, error: getErrorMessage(error) }, { status: 500 });
  }
}
