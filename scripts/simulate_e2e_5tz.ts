import mongoose from 'mongoose';
import connectDB from '@/lib/mongodb';
import LeadModel from '@/models/Lead';
import CallLogModel from '@/models/CallLog';
import ChatLogModel from '@/models/ChatLog';
import NotificationModel from '@/models/Notification';
import {
  MAX_AUTO_CALL_RETRIES,
  resolveUserIanaTimezone,
  getLocalPartsInTimezone,
  zonedWallTimeToUtc,
  scheduleFailedCallAutoRetry,
} from '@/lib/callRetryScheduler';
import {
  analyzeCallTranscriptIntelligence,
  executeIntelligentPostCallNextAction,
} from '@/lib/postCallIntelligence';
import { generateLeadContextEmailDraft } from '@/services/chat/chatFollowUpEmail.service';
import { createSystemNotification } from '@/lib/notifications';

interface TzTestSpec {
  key: string;
  label: string;
  expectedIana: string;
  phoneNumber: string;
  countryCode: string;
  authorFirst: string;
  authorLast: string;
  bookTopic: string;
  transcriptScenario: {
    name: string;
    transcript: string;
    summary: string;
    durationSecs: number;
    disconnectionReason: string;
    expectedActions: string[];
    expectEmailPrepared: boolean;
  };
}

const FIVE_TIMEZONE_SPECS: TzTestSpec[] = [
  {
    key: 'EST',
    label: 'US Eastern (Area 404)',
    expectedIana: 'America/New_York',
    phoneNumber: '+14045550101',
    countryCode: 'US',
    authorFirst: 'SimEst',
    authorLast: 'Tester',
    bookTopic: 'Urban Gardening Guide',
    transcriptScenario: {
      name: 'send_plans_email',
      transcript:
        'Alex: Hi SimEst, thanks for hopping on! You mentioned writing an Urban Gardening Guide.\n' +
        'Author: Yes! I have about half the manuscript done. Can you please email me your publishing packages, pricing, and 6-step roadmap so I can review them tonight?\n' +
        'Alex: Absolutely, I will send over our publishing plans and roadmap right to your email.',
      summary: 'Author asked for publishing packages, pricing, and roadmap to be emailed.',
      durationSecs: 145,
      disconnectionReason: 'agent_hangup',
      expectedActions: ['send_plans_email'],
      expectEmailPrepared: true,
    },
  },
  {
    key: 'CST',
    label: 'US Central (Area 312)',
    expectedIana: 'America/Chicago',
    phoneNumber: '+13125550102',
    countryCode: 'US',
    authorFirst: 'SimCst',
    authorLast: 'Tester',
    bookTopic: 'Chicago Architectural History',
    transcriptScenario: {
      name: 'flag_warm_for_closing',
      transcript:
        'Alex: Hi SimCst! Let us talk about your Chicago Architectural History manuscript.\n' +
        'Author: My manuscript is completely finished and edited! I am ready to publish this month and want to get started right away. How do I sign the agreement and lock in the Global plan?\n' +
        'Alex: That is fantastic! Let me get a senior publishing consultant to send your agreement and finalize onboarding today.',
      summary: 'Completed manuscript, very eager, asked how to sign agreement and start immediately.',
      durationSecs: 210,
      disconnectionReason: 'user_hangup',
      expectedActions: ['flag_warm_for_closing', 'send_plans_email'],
      expectEmailPrepared: true,
    },
  },
  {
    key: 'MST',
    label: 'US Mountain (Area 303)',
    expectedIana: 'America/Denver',
    phoneNumber: '+13035550103',
    countryCode: 'US',
    authorFirst: 'SimMst',
    authorLast: 'Tester',
    bookTopic: 'Rocky Mountain Trail Tales',
    transcriptScenario: {
      name: 'schedule_callback',
      transcript:
        'Alex: Hi SimMst, Alex from Marketing & Publishing House.\n' +
        'Author: Hi Alex, I just pulled into a meeting. Please call me back tomorrow at 2 PM Mountain Time so we can go over cover design properly.\n' +
        'Alex: Got it, we will call you back tomorrow at 2 PM Mountain Time!',
      summary: 'Author asked us to call back tomorrow at 2 PM Mountain Time.',
      durationSecs: 48,
      disconnectionReason: 'user_hangup',
      expectedActions: ['schedule_callback'],
      expectEmailPrepared: true,
    },
  },
  {
    key: 'PST',
    label: 'US Pacific (Area 213)',
    expectedIana: 'America/Los_Angeles',
    phoneNumber: '+12135550104',
    countryCode: 'US',
    authorFirst: 'SimPst',
    authorLast: 'Tester',
    bookTopic: 'Coastal Sci-Fi Anthology',
    transcriptScenario: {
      name: 'mark_not_interested',
      transcript:
        'Alex: Hi SimPst, calling about publishing your sci-fi anthology.\n' +
        'Author: Actually I already signed a contract with another publisher yesterday. I am no longer interested, please remove me from follow-up calls.\n' +
        'Alex: Understood, best of luck with your book! Have a great day.',
      summary: 'Author already signed elsewhere and asked not to be contacted again.',
      durationSecs: 38,
      disconnectionReason: 'user_hangup',
      expectedActions: ['mark_not_interested'],
      expectEmailPrepared: false,
    },
  },
  {
    key: 'PKT',
    label: 'Pakistan Standard Time (+92 / PK)',
    expectedIana: 'Asia/Karachi',
    phoneNumber: '+923005550105',
    countryCode: 'PK',
    authorFirst: 'SimPkt',
    authorLast: 'Tester',
    bookTopic: 'South Asian Culinary Heritage',
    transcriptScenario: {
      name: 'retry_in_3h',
      transcript:
        'Alex: Hello SimPkt, this is Alex from Marketing & Publishing House.\n' +
        'Author: Hello? Can you hear me? My signal is breaking up—\n' +
        '[Audio silence for 8 seconds before line dropped abruptly]',
      summary: 'Call audio cut out mid-greeting due to weak signal.',
      durationSecs: 14,
      disconnectionReason: 'error_sip_dropped',
      expectedActions: ['retry_in_3h'],
      expectEmailPrepared: true,
    },
  },
];

function formatLocalSummary(date: Date, ianaTz: string): string {
  return date.toLocaleString('en-US', {
    timeZone: ianaTz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
}

async function runSimulation() {
  await connectDB();

  const runTag = `sim_${Date.now()}`;
  const createdLeadIds: mongoose.Types.ObjectId[] = [];
  const createdChatIds: mongoose.Types.ObjectId[] = [];
  const createdCallLogIds: mongoose.Types.ObjectId[] = [];
  const failures: string[] = [];

  const assert = (cond: boolean, label: string, details?: string) => {
    if (!cond) {
      const msg = details ? `${label} -> ${details}` : label;
      failures.push(msg);
      console.error(`  ❌ FAIL: ${msg}`);
    } else {
      console.log(`  ✅ PASS: ${label}`);
    }
  };

  console.log(`\n🚀 Starting 5-Timezone Zero-PSTN E2E Simulation [${runTag}]`);
  console.log(`   Reference Window: 8:00 AM – 8:00 PM local | Retry Delay: +3h | Max Auto-Retries: ${MAX_AUTO_CALL_RETRIES}\n`);

  const summaryRows: Array<{
    tz: string;
    iana: string;
    attempt1Local: string;
    attempt2VoicemailNextDay: string;
    attempt3EarlyMorning: string;
    aiAction: string;
    notificationsCount: number;
    status: string;
  }> = [];

  try {
    for (const spec of FIVE_TIMEZONE_SPECS) {
      const failBefore = failures.length;
      const psid = `${runTag}_${spec.key}`;
      const simEmail = `sim.${spec.key.toLowerCase()}.${runTag}@example.invalid`;
      const authorName = `${spec.authorFirst} ${spec.authorLast}`;

      console.log(`\n====================================================================`);
      console.log(`🌍 Testing ${spec.key} | ${spec.label} (${spec.expectedIana})`);
      console.log(`====================================================================`);

      // STAGE 1: Chat -> Lead Creation & Simulated Outbound Call
      const chat = await ChatLogModel.create({
        senderPsid: psid,
        platform: 'web',
        chatType: 'Live',
        chatStatus: 'completed',
        countryCode: spec.countryCode,
        messages: [
          {
            role: 'agent',
            content: 'Hi! Are you writing a book right now?',
            timestamp: new Date(),
          },
          {
            role: 'user',
            content: `Yes, I am ${authorName}, writing "${spec.bookTopic}". You can reach me at ${spec.phoneNumber} or ${simEmail}.`,
            timestamp: new Date(),
          },
        ],
      });
      createdChatIds.push(chat._id);

      const lead = await LeadModel.create({
        firstName: spec.authorFirst,
        lastName: spec.authorLast,
        phoneNumber: spec.phoneNumber,
        email: simEmail,
        bookTopic: spec.bookTopic,
        writingStage: 'In Progress',
        source: 'live_chat_simulation',
        leadSource: 'Website Live Chat',
        senderPsid: psid,
        status: 'new',
        callStatus: 'initiated',
        callAttempts: 0,
      });
      createdLeadIds.push(lead._id);
      await ChatLogModel.updateOne({ _id: chat._id }, { $set: { leadId: lead._id } });

      const resolvedTz = resolveUserIanaTimezone({
        phoneNumber: lead.phoneNumber,
        countryCode: spec.countryCode,
      });
      assert(
        resolvedTz === spec.expectedIana,
        `Stage 1: TZ resolved to ${spec.expectedIana}`,
        `got ${resolvedTz}`
      );

      // Simulated outbound dial (NO ElevenLabs PSTN request made!)
      const call1 = await CallLogModel.create({
        leadId: lead._id,
        sessionId: psid,
        callStatus: 'initiated',
        triggerSource: 'sim_chat_to_call',
      });
      createdCallLogIds.push(call1._id);

      await createSystemNotification({
        type: 'call_started',
        severity: 'info',
        title: `Outbound Call Started — ${authorName}`,
        message: `Simulated outbound call to ${spec.phoneNumber} (${spec.key}).`,
        leadId: String(lead._id),
        callLogId: String(call1._id),
        chatId: String(chat._id),
        linkUrl: `/leads/${lead._id}`,
        dedupeKey: `sim_start_${call1._id}`,
      });

      // STAGE 2: Attempt #1 Unattended / SIP 603 Decline at 11:00 AM local -> +3h (2:00 PM same day)
      await CallLogModel.updateOne(
        { _id: call1._id },
        {
          $set: {
            callStatus: 'failed',
            callOutcome: 'no_answer',
            callErrorReason: 'dial failed with 603 Decline (SIP 603)',
          },
        }
      );
      await createSystemNotification({
        type: 'call_failed',
        severity: 'warning',
        title: `Call Failed — ${authorName}`,
        message: `dial failed with 603 Decline (SIP 603)`,
        leadId: String(lead._id),
        callLogId: String(call1._id),
        linkUrl: `/leads/${lead._id}`,
        dedupeKey: `sim_fail_${call1._id}`,
      });

      const base11AmUtc = zonedWallTimeToUtc(
        { year: 2026, month: 11, day: 20, hour: 11, minute: 0, second: 0 },
        spec.expectedIana
      );

      const retry1 = await scheduleFailedCallAutoRetry({
        leadId: String(lead._id),
        callLogId: String(call1._id),
        failureReason: 'dial failed with 603 Decline (SIP 603)',
        isLiveChannel: true,
        triggerSource: 'sim_stage2_attempt1',
        nowOverride: base11AmUtc,
        skipInngestDispatch: true,
      });

      const retry1Date = retry1.scheduledFor ? new Date(retry1.scheduledFor) : null;
      const retry1Local = retry1Date ? getLocalPartsInTimezone(retry1Date, spec.expectedIana) : null;

      assert(
        Boolean(
          retry1.scheduled &&
            retry1.attemptNumber === 1 &&
            retry1Local &&
            retry1Local.year === 2026 &&
            retry1Local.month === 11 &&
            retry1Local.day === 20 &&
            retry1Local.hour === 14 &&
            retry1Local.minute === 0
        ),
        `Stage 2: 11:00 AM fail schedules +3h retry at 2:00 PM same day`,
        JSON.stringify({ retry1, retry1Local })
      );

      const call1After = await CallLogModel.findById(call1._id).lean();
      assert(
        Boolean(call1After?.autoRetryScheduled && call1After?.autoRetryScheduledFor === retry1.scheduledFor),
        `Stage 2: CallLog #1 stamped with autoRetryScheduled lock`
      );

      // Context Email Draft & Per-CallLog Dedup Lock
      const draft1 = await generateLeadContextEmailDraft(String(lead._id), {
        mode: 'unreachable_phone',
        triggerSource: 'post_call_trigger',
        autoDispatchIfAllowed: false,
        callLogId: String(call1._id),
      });
      assert(
        Boolean(
          draft1.success &&
            !draft1.autoSent &&
            draft1.draft?.status === 'pending_approval' &&
            draft1.draft?.scenario === 'unreachable_phone' &&
            draft1.draft?.sourceCallLogId === String(call1._id)
        ),
        `Stage 2: Context email draft created (unreachable_phone, no live SMTP dispatch)`,
        JSON.stringify({ success: draft1.success, scenario: draft1.draft?.scenario })
      );

      const dupDraft1 = await generateLeadContextEmailDraft(String(lead._id), {
        mode: 'unreachable_phone',
        triggerSource: 'post_call_trigger',
        autoDispatchIfAllowed: false,
        callLogId: String(call1._id),
      });
      assert(
        Boolean(dupDraft1.success && dupDraft1.skippedDuplicateCallLog === true),
        `Stage 2: Re-trigger on same CallLog #1 blocked by deduplication lock`
      );

      // STAGE 3: Attempt #2 Voicemail at 6:15 PM local (+3h = 9:15 PM >= 8 PM -> Next Day 8:00 AM)
      const call2 = await CallLogModel.create({
        leadId: lead._id,
        sessionId: psid,
        callStatus: 'voicemail',
        callOutcome: 'voicemail',
        callDurationSecs: 22,
        callSummary: `Voicemail left: Hi, ${spec.authorFirst}, this is Alex from Marketing and Publishing...`,
        callErrorReason: 'voicemail_detected',
        triggerSource: 'sim_stage3_voicemail',
      });
      createdCallLogIds.push(call2._id);

      const base615PmUtc = zonedWallTimeToUtc(
        { year: 2026, month: 11, day: 20, hour: 18, minute: 15, second: 0 },
        spec.expectedIana
      );

      const retry2 = await scheduleFailedCallAutoRetry({
        leadId: String(lead._id),
        callLogId: String(call2._id),
        failureReason: 'voicemail_detected',
        isLiveChannel: true,
        triggerSource: 'sim_stage3_attempt2',
        nowOverride: base615PmUtc,
        skipInngestDispatch: true,
      });

      const retry2Date = retry2.scheduledFor ? new Date(retry2.scheduledFor) : null;
      const retry2Local = retry2Date ? getLocalPartsInTimezone(retry2Date, spec.expectedIana) : null;

      assert(
        Boolean(
          retry2.scheduled &&
            retry2.attemptNumber === 2 &&
            retry2Local &&
            retry2Local.year === 2026 &&
            retry2Local.month === 11 &&
            retry2Local.day === 21 &&
            retry2Local.hour === 8 &&
            retry2Local.minute === 0
        ),
        `Stage 3: 6:15 PM voicemail (+3h = 9:15 PM out-of-window) rolls over to Next Day 8:00 AM`,
        JSON.stringify({ retry2, retry2Local })
      );

      const draft2 = await generateLeadContextEmailDraft(String(lead._id), {
        mode: 'unreachable_phone',
        triggerSource: 'post_call_trigger',
        autoDispatchIfAllowed: false,
        callLogId: String(call2._id),
      });
      assert(
        Boolean(
          draft2.success &&
            draft2.state?.isCallScheduled === true &&
            draft2.draft?.sourceCallLogId === String(call2._id)
        ),
        `Stage 3: Context email refreshed for CallLog #2 reflecting Next-Day 8:00 AM retry`
      );

      // STAGE 4: Attempt #3 Early Morning 2:30 AM local (+3h = 5:30 AM < 8 AM -> Same Day 8:00 AM) + Attempt #4 Cutoff
      const call3 = await CallLogModel.create({
        leadId: lead._id,
        sessionId: psid,
        callStatus: 'failed',
        callOutcome: 'no_answer',
        callErrorReason: 'no_answer',
        triggerSource: 'sim_stage4_early_morning',
      });
      createdCallLogIds.push(call3._id);

      const base230AmUtc = zonedWallTimeToUtc(
        { year: 2026, month: 11, day: 21, hour: 2, minute: 30, second: 0 },
        spec.expectedIana
      );

      const retry3 = await scheduleFailedCallAutoRetry({
        leadId: String(lead._id),
        callLogId: String(call3._id),
        failureReason: 'no_answer',
        isLiveChannel: true,
        triggerSource: 'sim_stage4_attempt3',
        nowOverride: base230AmUtc,
        skipInngestDispatch: true,
      });

      const retry3Date = retry3.scheduledFor ? new Date(retry3.scheduledFor) : null;
      const retry3Local = retry3Date ? getLocalPartsInTimezone(retry3Date, spec.expectedIana) : null;

      assert(
        Boolean(
          retry3.scheduled &&
            retry3.attemptNumber === 3 &&
            retry3Local &&
            retry3Local.year === 2026 &&
            retry3Local.month === 11 &&
            retry3Local.day === 21 &&
            retry3Local.hour === 8 &&
            retry3Local.minute === 0
        ),
        `Stage 4: 2:30 AM fail (+3h = 5:30 AM < 8 AM) snaps to Same Day 8:00 AM`,
        JSON.stringify({ retry3, retry3Local })
      );

      // Attempt #4 exceeds MAX_AUTO_CALL_RETRIES (3)
      const call4 = await CallLogModel.create({
        leadId: lead._id,
        sessionId: psid,
        callStatus: 'failed',
        callOutcome: 'no_answer',
        callErrorReason: 'no_answer',
        triggerSource: 'sim_stage4_max_cutoff',
      });
      createdCallLogIds.push(call4._id);

      const retry4 = await scheduleFailedCallAutoRetry({
        leadId: String(lead._id),
        callLogId: String(call4._id),
        failureReason: 'no_answer',
        isLiveChannel: true,
        triggerSource: 'sim_stage4_attempt4',
        skipInngestDispatch: true,
      });

      const leadAfterMax = await LeadModel.findById(lead._id).lean();
      assert(
        Boolean(
          !retry4.scheduled &&
            retry4.maxRetriesReached === true &&
            leadAfterMax?.followUpStatus === 'manual_review_required'
        ),
        `Stage 4: Attempt #4 stops at MAX_AUTO_CALL_RETRIES=${MAX_AUTO_CALL_RETRIES} (manual_review_required)`,
        JSON.stringify({ retry4, followUpStatus: leadAfterMax?.followUpStatus })
      );

      // STAGE 5: Completed Call + Real Gemini Transcript Intelligence & Autonomous Next Action
      // Reset followUpStatus / status on synthetic lead to simulate connected consultation before intelligence executes
      await LeadModel.updateOne(
        { _id: lead._id },
        {
          $set: {
            callAttempts: 0,
            status: 'completed',
            callStatus: 'completed',
            followUpStatus: 'none',
          },
          $unset: { activeScheduleToken: '', preferredCallbackTime: '' },
        }
      );

      const call5 = await CallLogModel.create({
        leadId: lead._id,
        sessionId: psid,
        callStatus: 'completed',
        callDurationSecs: spec.transcriptScenario.durationSecs,
        callSummary: spec.transcriptScenario.summary,
        triggerSource: 'sim_stage5_completed',
      });
      createdCallLogIds.push(call5._id);

      await createSystemNotification({
        type: 'call_completed',
        severity: 'success',
        title: `Call Completed — ${authorName}`,
        message: `Connected call (${spec.transcriptScenario.durationSecs}s): ${spec.transcriptScenario.summary}`,
        leadId: String(lead._id),
        callLogId: String(call5._id),
        linkUrl: `/leads/${lead._id}`,
        dedupeKey: `sim_done_${call5._id}`,
      });

      const intelligence = await analyzeCallTranscriptIntelligence({
        transcriptText: spec.transcriptScenario.transcript,
        summaryText: spec.transcriptScenario.summary,
        durationSecs: spec.transcriptScenario.durationSecs,
        disconnectionReason: spec.transcriptScenario.disconnectionReason,
        elevenLabsOutcome: null,
        lastCompletedStage: 'discovery',
      });

      assert(
        Boolean(
          intelligence &&
            spec.transcriptScenario.expectedActions.includes(intelligence.recommendedNextAction)
        ),
        `Stage 5: Gemini selected expected next action [${spec.transcriptScenario.expectedActions.join('|')}]`,
        `got ${intelligence?.recommendedNextAction} (disposition=${intelligence?.disposition})`
      );

      const execRes = await executeIntelligentPostCallNextAction({
        leadId: String(lead._id),
        authorName,
        phoneNumber: spec.phoneNumber,
        callLogId: String(call5._id),
        durationSecs: spec.transcriptScenario.durationSecs,
        isLiveLead: true,
        intelligence,
        simulateOnly: true,
      });

      assert(
        execRes.emailPrepared === spec.transcriptScenario.expectEmailPrepared,
        `Stage 5: executeIntelligentPostCallNextAction emailPrepared=${spec.transcriptScenario.expectEmailPrepared}`,
        JSON.stringify(execRes)
      );

      // Verify notifications recorded in DB across the entire journey for this lead
      const leadNotifications = await NotificationModel.find({ leadId: lead._id }).lean();
      const notifTypes = new Set(leadNotifications.map((n: any) => n.type));
      assert(
        notifTypes.has('call_started') &&
          notifTypes.has('call_failed') &&
          notifTypes.has('call_retry_scheduled') &&
          notifTypes.has('email_drafted') &&
          notifTypes.has('call_completed') &&
          notifTypes.has('ai_next_action'),
        `Stage 5: All 6 lifecycle notification types present in MongoDB`,
        `found=[${Array.from(notifTypes).join(', ')}]`
      );

      summaryRows.push({
        tz: spec.key,
        iana: spec.expectedIana,
        attempt1Local: retry1Date ? formatLocalSummary(retry1Date, spec.expectedIana) : 'ERR',
        attempt2VoicemailNextDay: retry2Date ? formatLocalSummary(retry2Date, spec.expectedIana) : 'ERR',
        attempt3EarlyMorning: retry3Date ? formatLocalSummary(retry3Date, spec.expectedIana) : 'ERR',
        aiAction: intelligence?.recommendedNextAction || 'null',
        notificationsCount: leadNotifications.length,
        status: failures.length === failBefore ? 'PASS' : 'FAIL',
      });
    }
  } finally {
    // STAGE 6: Cleanup all synthetic records
    console.log(`\n🧹 Cleaning up synthetic test records...`);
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

  console.log('\n======================== 5-TIMEZONE SIMULATION MATRIX ========================');
  console.table(summaryRows);

  if (failures.length > 0) {
    console.error(`\n❌ SIMULATION FAILED with ${failures.length} failure(s):`);
    for (const f of failures) {
      console.error(` - ${f}`);
    }
    process.exit(1);
  }

  console.log(`\n✅ ALL 5 TIMEZONES & FULL E2E SIMULATION STAGES PASSED (0 real calls, 0 real emails)!`);
  process.exit(0);
}

runSimulation().catch((err) => {
  console.error('Fatal simulation error:', err);
  process.exit(1);
});

