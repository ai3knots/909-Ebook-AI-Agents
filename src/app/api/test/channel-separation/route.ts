import { NextResponse } from 'next/server';
import { BASE_IDENTITY_LIVE, LIVE_PRICING, LIVE_STAGE_PROMPTS } from '@/chat_to_call/live/prompts';
import { BASE_IDENTITY_SMM, SMM_PRICING, SMM_STAGE_PROMPTS } from '@/chat_to_call/smm/prompts';
import { LIVE_CHAT_TOOLS } from '@/chat_to_call/live/tools';
import { SMM_CHAT_TOOLS } from '@/chat_to_call/smm/tools';
import { liveChatGraph } from '@/chat_to_call/live/graph';
import { smmChatGraph } from '@/chat_to_call/smm/graph';
import { executeLiveChatAgent } from '@/chat_to_call/live';
import { executeSmmChatAgent } from '@/chat_to_call/smm';
import { executeChatToCallAgent } from '@/chat_to_call';
import { requireDebugRoute } from '@/lib/routeGuards';

export const dynamic = 'force-dynamic';

export async function GET() {
  const blocked = requireDebugRoute();
  if (blocked) return blocked;

  const results: any[] = [];

  // Test 1: Pricing Separation
  const liveHasLivePrices =
    BASE_IDENTITY_LIVE.includes('$699') &&
    BASE_IDENTITY_LIVE.includes('$999') &&
    BASE_IDENTITY_LIVE.includes('$1,799') &&
    BASE_IDENTITY_LIVE.includes('$299');

  const smmHasSmmPrices =
    BASE_IDENTITY_SMM.includes('$199') &&
    BASE_IDENTITY_SMM.includes('$399') &&
    BASE_IDENTITY_SMM.includes('$599');

  const noPriceLeakage =
    !BASE_IDENTITY_LIVE.includes('$199') &&
    !BASE_IDENTITY_LIVE.includes('$399') &&
    !BASE_IDENTITY_LIVE.includes('$599') &&
    !BASE_IDENTITY_SMM.includes('$699') &&
    !BASE_IDENTITY_SMM.includes('$999') &&
    !BASE_IDENTITY_SMM.includes('$1,799');

  results.push({
    test: '1. Pricing & Identity Separation',
    passed: liveHasLivePrices && smmHasSmmPrices && noPriceLeakage,
    details: {
      liveRates: LIVE_PRICING,
      smmRates: SMM_PRICING,
      liveHasLivePrices,
      smmHasSmmPrices,
      noPriceLeakage,
    },
  });

  // Test 2: Prompt Stages Completeness
  const stages = ['INITIAL_ENGAGEMENT', 'QUALIFYING', 'VALUE_CREATION', 'CONTACT_CAPTURE', 'PLANS', 'SCHEDULING'];
  const liveStagesPresent = stages.every((s) => Boolean((LIVE_STAGE_PROMPTS as any)[s]));
  const smmStagesPresent = stages.every((s) => Boolean((SMM_STAGE_PROMPTS as any)[s]));

  results.push({
    test: '2. Prompt Stages Completeness',
    passed: liveStagesPresent && smmStagesPresent,
    details: {
      liveStagesPresent,
      smmStagesPresent,
      totalLiveStages: Object.keys(LIVE_STAGE_PROMPTS).length,
      totalSmmStages: Object.keys(SMM_STAGE_PROMPTS).length,
    },
  });

  // Test 3: Tool Sets
  const liveToolNames: string[] = LIVE_CHAT_TOOLS.map((t: any) => t.name);
  const smmToolNames: string[] = SMM_CHAT_TOOLS.map((t: any) => t.name);
  const hasLiveTrigger = liveToolNames.includes('trigger_live_outbound_call');
  const hasSmmTrigger = smmToolNames.includes('trigger_live_outbound_call');

  results.push({
    test: '3. Dedicated Tool Nodes',
    passed: hasLiveTrigger && hasSmmTrigger && LIVE_CHAT_TOOLS.length >= 4 && SMM_CHAT_TOOLS.length >= 4,
    details: {
      liveTools: liveToolNames,
      smmTools: smmToolNames,
    },
  });

  // Test 4: Graph Compilation
  const liveGraphCompiled = Boolean(liveChatGraph && typeof liveChatGraph.invoke === 'function');
  const smmGraphCompiled = Boolean(smmChatGraph && typeof smmChatGraph.invoke === 'function');

  results.push({
    test: '4. Dedicated LangGraph Compilation',
    passed: liveGraphCompiled && smmGraphCompiled,
    details: {
      liveGraphCompiled,
      smmGraphCompiled,
    },
  });

  // Test 5: Live Chat Agent Execution Turn
  let liveExecutionPassed = false;
  let liveReply = '';
  try {
    const testLiveSid = `unit_test_live_${Date.now()}`;
    const liveRes = await executeLiveChatAgent({
      sessionId: testLiveSid,
      userMessage: 'Hello, what are your publishing packages on your website?',
      platform: 'web',
      chatType: 'Live',
    });
    liveReply = liveRes.reply;
    liveExecutionPassed = Boolean(liveRes.reply && liveRes.channel === 'live');
  } catch (err: any) {
    liveReply = `Error: ${err.message}`;
  }

  results.push({
    test: '5. executeLiveChatAgent Execution Turn',
    passed: liveExecutionPassed,
    sampleReply: liveReply.substring(0, 150) + '...',
  });

  // Test 6: SMM Agent Execution Turn
  let smmExecutionPassed = false;
  let smmReply = '';
  try {
    const testSmmSid = `unit_test_smm_${Date.now()}`;
    const smmRes = await executeSmmChatAgent({
      sessionId: testSmmSid,
      userMessage: 'Hello from Facebook Messenger, what packages do you offer?',
      platform: 'messenger',
      chatType: 'SMM',
    });
    smmReply = smmRes.reply;
    smmExecutionPassed = Boolean(smmRes.reply && smmRes.channel === 'smm');
  } catch (err: any) {
    smmReply = `Error: ${err.message}`;
  }

  results.push({
    test: '6. executeSmmChatAgent Execution Turn',
    passed: smmExecutionPassed,
    sampleReply: smmReply.substring(0, 150) + '...',
  });

  // Test 7: Master Dispatcher Auto-Routing
  let dispatcherPassed = false;
  try {
    const dispatchLive = await executeChatToCallAgent({
      sessionId: `unit_disp_live_${Date.now()}`,
      userMessage: 'Hi',
      channel: 'live',
    });
    const dispatchSmm = await executeChatToCallAgent({
      sessionId: `unit_disp_smm_${Date.now()}`,
      userMessage: 'Hi',
      channel: 'smm',
    });
    dispatcherPassed = dispatchLive.channel === 'live' && dispatchSmm.channel === 'smm';
  } catch (err: any) {
    dispatcherPassed = false;
  }

  results.push({
    test: '7. Master Dispatcher (executeChatToCallAgent)',
    passed: dispatcherPassed,
  });

  const allPassed = results.every((r) => r.passed);

  return NextResponse.json({
    success: allPassed,
    summary: allPassed ? 'ALL 7 UNIT TESTS PASSED PERFECTLY' : 'SOME TESTS FAILED',
    results,
  });
}
