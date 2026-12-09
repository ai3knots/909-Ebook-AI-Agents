/** When the AI caller hands a lead to sales. Usage: npx tsx scripts/test_handoff_rules.ts */
import { evaluateHandoff, type HandoffCall } from '../src/lib/handoff/handoffRules';

const voicemail: HandoffCall = { callStatus: 'completed', callOutcome: 'voicemail', callDurationSecs: 40 };
const silent: HandoffCall = { callStatus: 'completed', callOutcome: 'speak_no_word', callDurationSecs: 30 };
const noAnswer: HandoffCall = { callStatus: 'failed', callOutcome: 'failed', callDurationSecs: 0 };
const sip603: HandoffCall = { callStatus: 'failed', callErrorReason: 'Dial failed with 603 Decline', callDurationSecs: 0 };
const sip603Field: HandoffCall = { callStatus: 'failed', sipCode: 603 };
const talked: HandoffCall = { callStatus: 'completed', callOutcome: 'completed', callDurationSecs: 120 };
const shortHangup: HandoffCall = { callStatus: 'completed', callOutcome: 'hung_up_during_intro', callDurationSecs: 6 };
const ringing: HandoffCall = { callStatus: 'initiated' };
const phoneInSummary: HandoffCall = { callStatus: 'failed', callSummary: 'Called (603) 555-0100, no answer' } as HandoffCall;

// Calls are listed NEWEST FIRST.
const reason = (calls: HandoffCall[]) => evaluateHandoff(calls).reason;
const checks: Array<[string, unknown, unknown]> = [
  ['5 voicemails in a row → hand over', reason([voicemail, voicemail, voicemail, voicemail, voicemail]), 'unreachable_5_calls'],
  ['4 unconnected → bot keeps trying', reason([voicemail, noAnswer, silent, voicemail]), null],
  ['mixed voicemail / no answer / silence / short hang-up counts', reason([voicemail, noAnswer, silent, shortHangup, voicemail]), 'unreachable_5_calls'],
  ['a real conversation resets the count', reason([voicemail, voicemail, voicemail, voicemail, talked, voicemail]), null],
  ['3 × 603 in a row → hand over straight away', reason([sip603, sip603Field, sip603]), 'sip_603'],
  ['2 × 603 → bot keeps trying', reason([sip603, sip603]), null],
  ['603 run broken by a voicemail is not a 603 streak', reason([sip603, sip603, voicemail, sip603]), null],
  ['603s still count toward the 5 unconnected', reason([sip603, sip603, voicemail, sip603, noAnswer]), 'unreachable_5_calls'],
  ['a call still ringing is ignored', reason([ringing, sip603, sip603, sip603]), 'sip_603'],
  ['the just-failed call counts even if its log still says initiated', reason([{ ...ringing, isCurrentFailure: true, failureText: 'SIP 603' }, sip603, sip603]), 'sip_603'],
  ['area code 603 in a summary is not a SIP 603', evaluateHandoff([phoneInSummary, phoneInSummary, phoneInSummary]).sip603Streak, 0],
  ['no calls → nothing', reason([]), null],
  ['streak numbers are reported', evaluateHandoff([sip603, voicemail, talked]).unconnectedStreak, 2],
];

let failed = 0;
for (const [name, actual, expected] of checks) {
  const pass = actual === expected;
  if (!pass) failed++;
  console.log(`${pass ? '✅' : '❌'} ${name}${pass ? '' : ` (got ${String(actual)}, expected ${String(expected)})`}`);
}
console.log(failed ? `\n${failed} failed` : `\nAll ${checks.length} passed`);
process.exit(failed ? 1 : 0);
