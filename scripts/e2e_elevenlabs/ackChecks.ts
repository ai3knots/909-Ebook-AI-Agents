import type { E2ECheckResult, E2ESimulationResult } from './scenarios';

/**
 * Runs on EVERY voice scenario: Alex must not repeat stock acknowledgements ("I completely understand" ...).
 * Mirrors the HOW YOU START A REPLY rule in scripts/lib/ackVarietyBlocks.ts.
 */
/** Internal reasoning / tool names spoken out loud (seen once: "Thinking Process: ... notify_condition_1_met"). */
const REASONING_LEAK = /thinking process|notify_condition|default_api|tool declarations|\*\*condition \d/i;
const BANNED = /\bI (?:completely|totally) understand\b/i;
const OPENERS: Array<[string, RegExp]> = [
  ['I understand', /^I understand\b/i],
  ['That makes sense', /^That makes (?:perfect |total |complete )?sense\b/i],
  ['Absolutely', /^Absolutely\b/i],
  ['Got it', /^Got it\b/i],
  ['Of course', /^Of course\b/i],
  ['Certainly', /^Certainly\b/i],
  ['Understood', /^Understood\b/i],
  ['Wonderful', /^Wonderful\b/i],
];

export function ackChecks(sim: E2ESimulationResult): E2ECheckResult[] {
  const replies = sim.transcript.filter((t) => t.role === 'agent' && t.message).map((t) => t.message.trim());
  const banned = replies.filter((r) => BANNED.test(r));
  const repeated = OPENERS.map(([name, re]) => [name, replies.filter((r) => re.test(r)).length] as const).filter(([, n]) => n > 1);
  const isAck = (r: string) => BANNED.test(r.slice(0, 40)) || OPENERS.some(([, re]) => re.test(r));
  const backToBack = replies.some((r, i) => i > 0 && isAck(r) && isAck(replies[i - 1]));
  return [
    { ok: banned.length === 0, label: 'Never says "I completely understand"', detail: banned.length ? `${banned.length}x: ${banned[0].slice(0, 120)}` : undefined },
    { ok: repeated.length === 0, label: 'No acknowledgement opener used more than once', detail: repeated.map(([n, c]) => `${n} x${c}`).join(', ') || undefined },
    { ok: !backToBack, label: 'Never two replies in a row opening with an acknowledgement' },
    { ok: !replies.some((r) => REASONING_LEAK.test(r)), label: 'Never speaks its reasoning or tool names', detail: replies.find((r) => REASONING_LEAK.test(r))?.slice(0, 120) },
  ];
}
