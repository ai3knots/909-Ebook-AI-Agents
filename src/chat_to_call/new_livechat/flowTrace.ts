/**
 * Per-turn flow trace for the live chat: which stage ran, whether the contact ask was unlocked (and why),
 * and which question/directive Alex was told to use. The evaluator and state block fill it in during the
 * turn (via the session store); the agent saves one entry per turn on ChatLog.stageTrace.
 */
export interface FlowTraceEntry {
  at: Date;
  userMessage: string;
  stage: string;
  serviceTrack?: string | null;
  intent?: string;
  topicKnown?: boolean;
  hookUnlocked?: boolean;
  /** Why the contact ask is open, e.g. "discovery_complete" or "stall_safety_net"; "locked" when closed. */
  unlockReason?: string;
  nextQuestion?: string;
  directive?: string;
}

export const FLOW_TRACE_MAX_ENTRIES = 60;

/** Short label of the first flow directive in a state block (e.g. "GHOSTWRITING LEAD CAPTURE ..."). */
export function firstDirectiveLabel(lines: string[]): string | undefined {
  const line = lines.find((l) => /^- [A-Z0-9 &/+().'-]{6,}(?:DIRECTIVE|CLOSE|GATE|QUESTION|OFFER|HOOK)\b/.test(l));
  return line ? line.slice(2, 90).split(':')[0].trim() : undefined;
}

export function buildFlowTraceEntry(
  partial: Partial<FlowTraceEntry> | undefined,
  stage: string,
  userMessage: string
): FlowTraceEntry {
  return { ...(partial || {}), at: new Date(), stage, userMessage: userMessage.slice(0, 120) };
}

/** One readable log line per turn so live debugging shows the flow without opening the database. */
export function logFlowTrace(sessionId: string, entry: FlowTraceEntry): void {
  console.log(
    `[LiveChat Flow] ${sessionId} | stage=${entry.stage} track=${entry.serviceTrack || '-'} intent=${entry.intent || '-'} ` +
      `hook=${entry.hookUnlocked ? `OPEN(${entry.unlockReason})` : 'locked'} topic=${entry.topicKnown ? 'yes' : 'no'} ` +
      `directive="${entry.directive || '-'}" next="${(entry.nextQuestion || '').slice(0, 60)}"`
  );
}
