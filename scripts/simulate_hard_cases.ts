import mongoose from 'mongoose';
import connectDB from '@/lib/mongodb';
import LeadModel from '@/models/Lead';
import CallLogModel from '@/models/CallLog';
import ChatLogModel from '@/models/ChatLog';
import NotificationModel from '@/models/Notification';
import {
  resolveUserIanaTimezone,
  getLocalPartsInTimezone,
  zonedWallTimeToUtc,
  computeThreeHourRetrySlot,
  scheduleFailedCallAutoRetry,
} from '@/lib/callRetryScheduler';
import {
  analyzeCallTranscriptIntelligence,
  executeIntelligentPostCallNextAction,
} from '@/lib/postCallIntelligence';
import { generateLeadContextEmailDraft } from '@/services/chat/chatFollowUpEmail.service';
import { createSystemNotification } from '@/lib/notifications';

async function runHardCases() {
  await connectDB();

  const runTag = `hard_${Date.now()}`;
  const createdLeadIds: mongoose.Types.ObjectId[] = [];
  const createdChatIds: mongoose.Types.ObjectId[] = [];
  const createdCallLogIds: mongoose.Types.ObjectId[] = [];
  const failures: string[] = [];
  let passedCount = 0;

  const assert = (cond: boolean, label: string, details?: string) => {
    if (!cond) {
      const msg = details ? `${label} -> ${details}` : label;
      failures.push(msg);
      console.error(`  ❌ FAIL: ${msg}`);
    } else {
      passedCount += 1;
      console.log(`  ✅ PASS: ${label}`);
    }
  };

  console.log(`\n🔥 Starting Hard-Cases & Adversarial Stress Suite [${runTag}]\n`);

  try {
    // =========================================================================
    // SUITE 1: Exact Minute Boundaries, Month/Year Rollovers, DST & Half-Hour TZ
    // =========================================================================
    console.log('=== SUITE 1: Exact Window Boundaries, Year-End Rollover, DST & Half-Hour TZ ===');

    const boundaryCases: Array<{
      label: string;
      tz: string;
      input: { year: number; month: number; day: number; hour: number; minute: number };
      expect: { year: number; month: number; day: number; hour: number; minute: number; adjusted: boolean };
    }> = [
      {
        label: '4:59 PM EST (+3h = 7:59 PM) stays inside window',
        tz: 'America/New_York',
        input: { year: 2026, month: 11, day: 20, hour: 16, minute: 59 },
        expect: { year: 2026, month: 11, day: 20, hour: 19, minute: 59, adjusted: false },
      },
      {
        label: '5:00 PM EST (+3h = 8:00 PM exact upper boundary) rolls to Next Day 8:00 AM',
        tz: 'America/New_York',
        input: { year: 2026, month: 11, day: 20, hour: 17, minute: 0 },
        expect: { year: 2026, month: 11, day: 21, hour: 8, minute: 0, adjusted: true },
      },
      {
        label: '4:59 AM PST (+3h = 7:59 AM) snaps to Same Day 8:00 AM',
        tz: 'America/Los_Angeles',
        input: { year: 2026, month: 11, day: 20, hour: 4, minute: 59 },
        expect: { year: 2026, month: 11, day: 20, hour: 8, minute: 0, adjusted: true },
      },
      {
        label: '5:00 AM PST (+3h = 8:00 AM exact lower boundary) stays 8:00 AM without adjustment',
        tz: 'America/Los_Angeles',
        input: { year: 2026, month: 11, day: 20, hour: 5, minute: 0 },
        expect: { year: 2026, month: 11, day: 20, hour: 8, minute: 0, adjusted: false },
      },
      {
        label: '11:30 PM CST (+3h = 2:30 AM next day) snaps to Next Day 8:00 AM (not +2 days)',
        tz: 'America/Chicago',
        input: { year: 2026, month: 11, day: 20, hour: 23, minute: 30 },
        expect: { year: 2026, month: 11, day: 21, hour: 8, minute: 0, adjusted: true },
      },
      {
        label: 'Year-End Rollover: Dec 31 2026 6:30 PM MST -> Jan 1 2027 8:00 AM MST',
        tz: 'America/Denver',
        input: { year: 2026, month: 12, day: 31, hour: 18, minute: 30 },
        expect: { year: 2027, month: 1, day: 1, hour: 8, minute: 0, adjusted: true },
      },
      {
        label: 'Non-Leap Month-End: Feb 28 2027 7:00 PM PKT -> Mar 1 2027 8:00 AM PKT',
        tz: 'Asia/Karachi',
        input: { year: 2027, month: 2, day: 28, hour: 19, minute: 0 },
        expect: { year: 2027, month: 3, day: 1, hour: 8, minute: 0, adjusted: true },
      },
      {
        label: 'DST Spring-Forward: Mar 7 2026 11:30 PM EST -> Mar 8 2026 8:00 AM EDT',
        tz: 'America/New_York',
        input: { year: 2026, month: 3, day: 7, hour: 23, minute: 30 },
        expect: { year: 2026, month: 3, day: 8, hour: 8, minute: 0, adjusted: true },
      },
      {
        label: 'DST Fall-Back: Oct 31 2026 11:30 PM EDT -> Nov 1 2026 8:00 AM EST',
        tz: 'America/New_York',
        input: { year: 2026, month: 10, day: 31, hour: 23, minute: 30 },
        expect: { year: 2026, month: 11, day: 1, hour: 8, minute: 0, adjusted: true },
      },
      {
        label: 'Half-Hour Offset TZ: Asia/Kolkata (UTC+5:30) 5:15 PM -> Next Day 8:00 AM IST',
        tz: 'Asia/Kolkata',
        input: { year: 2026, month: 11, day: 20, hour: 17, minute: 15 },
        expect: { year: 2026, month: 11, day: 21, hour: 8, minute: 0, adjusted: true },
      },
    ];

    for (const c of boundaryCases) {
      const nowUtc = zonedWallTimeToUtc({ ...c.input, second: 0 }, c.tz);
      const slot = computeThreeHourRetrySlot(nowUtc, c.tz);
      const local = getLocalPartsInTimezone(slot.scheduledAt, c.tz);
      assert(
        local.year === c.expect.year &&
          local.month === c.expect.month &&
          local.day === c.expect.day &&
          local.hour === c.expect.hour &&
          local.minute === c.expect.minute &&
          slot.adjustedToMorningWindow === c.expect.adjusted,
        c.label,
        JSON.stringify({ got: local, adjusted: slot.adjustedToMorningWindow, expected: c.expect })
      );
    }

    // Verify DST Fall-Back exact UTC offset (Nov 1 2026 8:00 AM EST = 13:00:00Z, NOT 12:00:00Z)
    const dstFallNow = zonedWallTimeToUtc({ year: 2026, month: 10, day: 31, hour: 23, minute: 30, second: 0 }, 'America/New_York');
    const dstFallSlot = computeThreeHourRetrySlot(dstFallNow, 'America/New_York');
    assert(
      dstFallSlot.scheduledAt.toISOString() === '2026-11-01T13:00:00.000Z',
      'DST Fall-Back UTC instant is exact 2026-11-01T13:00:00.000Z (EST = UTC-5)',
      `got ${dstFallSlot.scheduledAt.toISOString()}`
    );

    // =========================================================================
    // SUITE 2: Guard Rails, Timezone Precedence, Cross-Session Email & Dedup
    // =========================================================================
    console.log('\n=== SUITE 2: Guard Rails, TZ Precedence, Cross-Session Email & Dedup ===');

    // 2A: preferredTimezone overrides phone area code (404 = EST, preferred = PST)
    const overrideTz = resolveUserIanaTimezone({
      preferredTimezone: 'PST',
      phoneNumber: '+14045550199',
      countryCode: 'US',
    });
    assert(overrideTz === 'America/Los_Angeles', 'preferredTimezone=PST overrides 404 EST area code', `got ${overrideTz}`);

    // 2B: Half-hour timezone round-trip (India +91 -> GMT+5:30 -> Asia/Kolkata)
    const indiaTz1 = resolveUserIanaTimezone({ phoneNumber: '+919820555101', countryCode: 'IN' });
    const indiaTz2 = resolveUserIanaTimezone({ preferredTimezone: 'GMT+5:30', phoneNumber: '+14045550199' });
    assert(
      indiaTz1 === 'Asia/Kolkata' && indiaTz2 === 'Asia/Kolkata',
      'India +91 & GMT+5:30 both resolve to Asia/Kolkata',
      `got ${indiaTz1} / ${indiaTz2}`
    );

    // 2C: Guard — Explicit callback protection
    const explicitLead = await LeadModel.create({
      firstName: 'Explicit',
      lastName: 'Callback',
      phoneNumber: '+14045550111',
      status: 'scheduled',
      callStatus: 'scheduled',
      followUpStatus: 'callback_requested',
      activeScheduleToken: 'sched_user_explicit_999',
      preferredCallbackTime: '2026-11-25T18:00:00.000Z',
      callAttempts: 0,
    });
    createdLeadIds.push(explicitLead._id);

    const explicitRes = await scheduleFailedCallAutoRetry({
      leadId: String(explicitLead._id),
      failureReason: 'no_answer',
      skipInngestDispatch: true,
    });
    assert(
      !explicitRes.scheduled && explicitRes.reason === 'explicit_callback_already_scheduled',
      'Guard: Explicit author-requested callback is NOT overwritten by 3h auto-retry',
      JSON.stringify(explicitRes)
    );

    // 2D: Guard — not_interested lead protection
    const niLead = await LeadModel.create({
      firstName: 'Not',
      lastName: 'Interested',
      phoneNumber: '+14045550112',
      status: 'not_interested',
      callStatus: 'completed',
      lastCallOutcome: 'not_interested',
      callAttempts: 0,
    });
    createdLeadIds.push(niLead._id);

    const niRes = await scheduleFailedCallAutoRetry({
      leadId: String(niLead._id),
      failureReason: 'no_answer',
      skipInngestDispatch: true,
    });
    assert(
      !niRes.scheduled && niRes.reason === 'not_interested',
      'Guard: not_interested lead is NEVER auto-retried',
      JSON.stringify(niRes)
    );

    // 2E: Guard — Invalid phone protection
    const badPhoneLead = await LeadModel.create({
      firstName: 'Bad',
      lastName: 'Phone',
      phoneNumber: 'pending_phone',
      status: 'new',
      callStatus: 'pending',
    });
    createdLeadIds.push(badPhoneLead._id);

    const badPhoneRes = await scheduleFailedCallAutoRetry({
      leadId: String(badPhoneLead._id),
      failureReason: 'dial_error',
      skipInngestDispatch: true,
    });
    assert(
      !badPhoneRes.scheduled && badPhoneRes.reason === 'invalid_phone',
      'Guard: pending_phone safely rejected with invalid_phone',
      JSON.stringify(badPhoneRes)
    );

    // 2F: Cross-Session Email Discovery (Lead has NO email, latest chat has NO email, older phone-matched chat HAS email)
    const crossPhone = '+13125550188';
    const olderChat = await ChatLogModel.create({
      senderPsid: `${runTag}_older_session`,
      platform: 'web',
      chatType: 'Live',
      chatStatus: 'completed',
      messages: [
        {
          role: 'user',
          content: `Hey my phone is ${crossPhone} and my email is recovered.author.${runTag}@example.invalid`,
          timestamp: new Date(Date.now() - 3600_000),
        },
      ],
    });
    createdChatIds.push(olderChat._id);

    const crossLead = await LeadModel.create({
      firstName: 'CrossSession',
      lastName: 'Author',
      phoneNumber: crossPhone,
      bookTopic: 'Cross Session Mystery',
      senderPsid: `${runTag}_new_session`,
      status: 'failed',
      callStatus: 'failed',
    });
    createdLeadIds.push(crossLead._id);

    const crossCall = await CallLogModel.create({
      leadId: crossLead._id,
      callStatus: 'failed',
      callErrorReason: 'SIP 603 Decline',
    });
    createdCallLogIds.push(crossCall._id);

    const crossDraft = await generateLeadContextEmailDraft(String(crossLead._id), {
      mode: 'unreachable_phone',
      triggerSource: 'post_call_trigger',
      autoDispatchIfAllowed: false,
      callLogId: String(crossCall._id),
    });
    assert(
      Boolean(
        crossDraft.success &&
          crossDraft.draft?.recipientEmail === `recovered.author.${runTag}@example.invalid`
      ),
      'Cross-Session Email Discovery recovered email from older phone-matched ChatLog',
      `got recipientEmail=${crossDraft.draft?.recipientEmail}`
    );

    // 2G: Notification dedupeKey idempotency
    const dedupeKey = `hard_dedupe_${runTag}`;
    await createSystemNotification({
      type: 'call_failed',
      severity: 'warning',
      title: 'Dedupe Test 1',
      message: 'First trigger',
      leadId: String(crossLead._id),
      dedupeKey,
    });
    await createSystemNotification({
      type: 'call_failed',
      severity: 'warning',
      title: 'Dedupe Test 2',
      message: 'Duplicate trigger',
      leadId: String(crossLead._id),
      dedupeKey,
    });
    const dedupedCount = await NotificationModel.countDocuments({ dedupeKey });
    assert(dedupedCount === 1, 'Notification dedupeKey prevents duplicate DB rows', `count=${dedupedCount}`);

    // =========================================================================
    // SUITE 3: Concurrency Race Condition (Webhook + Polling Simultaneous Fire)
    // =========================================================================
    console.log('\n=== SUITE 3: Concurrency Race Condition (Simultaneous Webhook + Polling) ===');

    const raceLead = await LeadModel.create({
      firstName: 'Race',
      lastName: 'Condition',
      phoneNumber: '+14045550177',
      status: 'failed',
      callStatus: 'failed',
      callAttempts: 0,
    });
    createdLeadIds.push(raceLead._id);

    const raceCall = await CallLogModel.create({
      leadId: raceLead._id,
      callStatus: 'failed',
      callErrorReason: 'dial failed with 603 Decline (SIP 603)',
    });
    createdCallLogIds.push(raceCall._id);

    const [rA, rB] = await Promise.all([
      scheduleFailedCallAutoRetry({
        leadId: String(raceLead._id),
        callLogId: String(raceCall._id),
        failureReason: 'SIP 603',
        skipInngestDispatch: true,
      }),
      scheduleFailedCallAutoRetry({
        leadId: String(raceLead._id),
        callLogId: String(raceCall._id),
        failureReason: 'SIP 603',
        skipInngestDispatch: true,
      }),
    ]);

    const raceLeadAfter = await LeadModel.findById(raceLead._id).lean();
    const scheduledWinners = [rA, rB].filter((r) => r.scheduled).length;
    assert(
      scheduledWinners === 1 && raceLeadAfter?.callAttempts === 1,
      'Concurrency Race: Simultaneous webhook + polling schedules ONLY ONCE (callAttempts=1)',
      JSON.stringify({ rA, rB, callAttempts: raceLeadAfter?.callAttempts })
    );

    // =========================================================================
    // SUITE 4: Hard / Adversarial Gemini Post-Call Transcript Cases
    // =========================================================================
    console.log('\n=== SUITE 4: Adversarial & Nuanced Gemini Post-Call Transcripts ===');

    // 4A: "I will call you back" trap (must NOT schedule agent callback)
    const hardA = await analyzeCallTranscriptIntelligence({
      transcriptText:
        'Alex: Hi Jordan, following up on your memoir.\n' +
        'Author: Hey Alex, I am swamped with travel this week. Please do not call me back — I have your number saved and I will call you back next Tuesday once I wrap up chapter ten.\n' +
        'Alex: Totally fine, Jordan, reach out whenever you are ready!',
      summaryText: 'Author insisted they will call us back next week and asked us not to call.',
      durationSecs: 42,
      disconnectionReason: 'user_hangup',
      elevenLabsOutcome: null,
      lastCompletedStage: 'discovery',
    });
    assert(
      Boolean(
        hardA &&
          hardA.disposition === 'client_will_call_back' &&
          hardA.recommendedNextAction === 'await_client_callback' &&
          !hardA.explicitCallbackTime
      ),
      'Hard Transcript A ("I will call you back" trap) -> await_client_callback & explicitCallbackTime=null',
      JSON.stringify(hardA)
    );

    // 4B: Price-shy author asking for process/roadmap WITHOUT pricing
    const hardB = await analyzeCallTranscriptIntelligence({
      transcriptText:
        'Alex: Would you like me to email our publishing guide?\n' +
        'Author: Yes, please email me the 6-step publishing roadmap and package overview, but please do NOT include pricing numbers yet since I am sharing this document with my co-author first.\n' +
        'Alex: Sure thing, I will send the roadmap without prices.',
      summaryText: 'Author wants publishing roadmap emailed without pricing figures.',
      durationSecs: 95,
      disconnectionReason: 'agent_hangup',
      elevenLabsOutcome: null,
      lastCompletedStage: 'plans',
    });
    assert(
      Boolean(
        hardB &&
          hardB.recommendedNextAction === 'send_plans_email' &&
          hardB.emailScenario === 'plans_roadmap' &&
          hardB.includePrices === false
      ),
      'Hard Transcript B (Price-shy roadmap request) -> send_plans_email & includePrices=false',
      JSON.stringify(hardB)
    );

    // 4C: Specific Kickstarter plan + ISBN/distribution promise
    const hardC = await analyzeCallTranscriptIntelligence({
      transcriptText:
        'Alex: Which publishing tier caught your eye?\n' +
        'Author: I specifically want details on the Kickstarter plan. Can you email me the Kickstarter package with pricing and confirm whether ISBN registration and Barnes & Noble distribution are included?\n' +
        'Alex: Absolutely, I will email you the Kickstarter plan details covering ISBN and Barnes & Noble.',
      summaryText: 'Author specifically requested Kickstarter plan pricing and ISBN/B&N details via email.',
      durationSecs: 130,
      disconnectionReason: 'agent_hangup',
      elevenLabsOutcome: null,
      lastCompletedStage: 'plans',
    });
    assert(
      Boolean(
        hardC &&
          hardC.recommendedNextAction === 'send_plans_email' &&
          hardC.selectedPlan === 'kickstarter' &&
          hardC.includePrices === true
      ),
      'Hard Transcript C (Specific Kickstarter plan + ISBN promise) -> selectedPlan=kickstarter & includePrices=true',
      JSON.stringify(hardC)
    );

    // 4D: Voicemail greeting disguised as connected call
    const hardD = await analyzeCallTranscriptIntelligence({
      transcriptText:
        'System: Hi, you have reached 555-0199. I am unable to take your call right now. Please leave your name and number after the beep.\n' +
        'Alex: Hi, this is Alex from Marketing and Publishing House, call me back whenever ready.',
      summaryText: 'Reached automated voicemail greeting; agent left voicemail.',
      durationSecs: 21,
      disconnectionReason: 'agent_hangup',
      elevenLabsOutcome: null,
      lastCompletedStage: 'greeting',
    });
    assert(
      Boolean(
        hardD &&
          hardD.disposition === 'voicemail_or_unanswered' &&
          hardD.recommendedNextAction === 'retry_in_3h' &&
          hardD.emailScenario === 'unreachable_phone'
      ),
      'Hard Transcript D (Voicemail disguised as connected call) -> voicemail_or_unanswered + retry_in_3h',
      JSON.stringify(hardD)
    );

    // 4E: Wrong number / polite decline + executeIntelligentPostCallNextAction cancels everything
    const hardE = await analyzeCallTranscriptIntelligence({
      transcriptText:
        'Alex: Hi, calling about your book project.\n' +
        'Author: Oh sorry, I think you have the wrong number. I have never written a book.\n' +
        'Alex: Apologies for the mix-up! Have a nice day.',
      summaryText: 'Wrong number; person has never written a book.',
      durationSecs: 19,
      disconnectionReason: 'user_hangup',
      elevenLabsOutcome: null,
      lastCompletedStage: 'greeting',
    });
    assert(
      Boolean(
        hardE &&
          hardE.disposition === 'not_interested' &&
          hardE.recommendedNextAction === 'mark_not_interested' &&
          hardE.recommendManualRedial === false
      ),
      'Hard Transcript E (Wrong number) -> not_interested + recommendManualRedial=false',
      JSON.stringify(hardE)
    );

    const wrongNumLead = await LeadModel.create({
      firstName: 'Wrong',
      lastName: 'Number',
      phoneNumber: '+14045550198',
      status: 'scheduled',
      callStatus: 'completed',
      followUpStatus: 'auto_retry_scheduled',
      activeScheduleToken: 'retry3h_old',
    });
    createdLeadIds.push(wrongNumLead._id);

    const execE = await executeIntelligentPostCallNextAction({
      leadId: String(wrongNumLead._id),
      authorName: 'Wrong Number',
      phoneNumber: '+14045550198',
      durationSecs: 19,
      isLiveLead: true,
      intelligence: hardE,
      simulateOnly: true,
    });
    const wrongNumAfter = await LeadModel.findById(wrongNumLead._id).lean();
    assert(
      Boolean(
        execE.actionTaken === 'mark_not_interested' &&
          !execE.emailPrepared &&
          wrongNumAfter?.status === 'not_interested' &&
          wrongNumAfter?.followUpStatus === 'cancelled' &&
          !wrongNumAfter?.activeScheduleToken
      ),
      'Hard Transcript E execution cancels schedule token and sets not_interested',
      JSON.stringify({ execE, status: wrongNumAfter?.status, followUpStatus: wrongNumAfter?.followUpStatus })
    );
  } finally {
    console.log('\n🧹 Cleaning up synthetic hard-case test records...');
    if (createdLeadIds.length > 0) {
      await NotificationModel.deleteMany({ leadId: { $in: createdLeadIds } }).catch(() => null);
    }
    if (createdCallLogIds.length > 0) {
      await CallLogModel.deleteMany({ _id: { $in: createdCallLogIds } }).catch(() => null);
    }
    if (createdChatIds.length > 0) {
      await ChatLogModel.deleteMany({ _id: { $in: createdChatIds } }).catch(() => null);
    }
    if (createdLeadIds.length > 0) {
      await LeadModel.deleteMany({ _id: { $in: createdLeadIds } }).catch(() => null);
    }
    await mongoose.disconnect().catch(() => null);
  }

  console.log(`\n======================== HARD-CASES SUMMARY ========================`);
  console.log(`Passed: ${passedCount} | Failed: ${failures.length}`);
  if (failures.length > 0) {
    console.error('\n❌ FAILURES DETECTED:');
    for (const f of failures) {
      console.error(`  - ${f}`);
    }
    process.exit(1);
  }

  console.log('\n✅ ALL HARD-CASE STRESS TESTS PASSED!');
  process.exit(0);
}

runHardCases().catch((err) => {
  console.error('Fatal error:', err);
  process.exit(1);
});

