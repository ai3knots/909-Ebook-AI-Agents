import fs from 'fs';
import path from 'path';
import { AIMessage, BaseMessage, HumanMessage } from '@langchain/core/messages';
import { BILLING_SCENARIOS } from './scenarios_billing';
import { BILLING_RESUME_SCENARIOS } from './scenarios_billing_resume';
import { OPEN_INVOICE_SCENARIOS } from './scenarios_billing_open_invoice';
import { HUMAN_BILLING_SCENARIOS } from './scenarios_human_billing';
import { CHAT_PRICING_SCENARIOS } from './scenarios_chat_pricing';
import { PLAN_PLATFORM_SCENARIOS } from './scenarios_plan_platforms';
import { MARKETING_PLAN_SCENARIOS } from './scenarios_marketing_plans';
import { ackChecks } from './ackChecks';
import { AUTO_BILLING_SCENARIOS } from './scenarios_auto_billing';
import { resolveToolMockOverrides } from './toolMocks';
import { BOOK_COMFORT_SCENARIOS } from './scenarios_book_comfort';
import { CLOSING_SCENARIOS } from './scenarios_closing';
import { E2E_SCENARIOS as BASE_SCENARIOS, type E2ECheckResult, type E2EContextSnapshot, type E2EScenarioSpec, type E2ESimulationResult } from './scenarios';

function loadEnvFile(filePath: string) {
  if (!fs.existsSync(filePath)) return;
  for (const rawLine of fs.readFileSync(filePath, 'utf8').split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIdx = line.indexOf('=');
    if (eqIdx === -1) continue;
    const key = line.slice(0, eqIdx).trim();
    const val = line.slice(eqIdx + 1).trim().replace(/^['"]|['"]$/g, '');
    if (!process.env[key]) process.env[key] = val;
  }
}

loadEnvFile(path.join(process.cwd(), '.env.local'));
loadEnvFile(path.join(process.cwd(), '.env'));

const E2E_SCENARIOS = [...BASE_SCENARIOS, ...BILLING_SCENARIOS, ...BILLING_RESUME_SCENARIOS, ...OPEN_INVOICE_SCENARIOS, ...HUMAN_BILLING_SCENARIOS, ...CHAT_PRICING_SCENARIOS, ...PLAN_PLATFORM_SCENARIOS, ...MARKETING_PLAN_SCENARIOS, ...AUTO_BILLING_SCENARIOS, ...BOOK_COMFORT_SCENARIOS, ...CLOSING_SCENARIOS];
/** Defaults to the live-chat Alex billing agent; --agent=<id> targets another (e.g. the old Sarah agent agent_0001...). */
const AGENT_ID =
  process.argv.find((a) => a.startsWith('--agent='))?.split('=')[1] || 'agent_2501m8p8vdz2fd2baf5qne4teqmp';

async function elFetch(apiKey: string, endpoint: string, init?: RequestInit) {
  const res = await fetch(`https://api.elevenlabs.io${endpoint}`, {
    ...init,
    headers: {
      'xi-api-key': apiKey,
      'Content-Type': 'application/json',
      ...(init?.headers || {}),
    },
  });
  const text = await res.text();
  let json: any = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = { raw: text };
  }
  return { status: res.status, ok: res.ok, data: json, raw: text };
}

async function runLiveChatPhase(spec: E2EScenarioSpec, sessionId: string) {
  const { newLiveChatGraph, extractMessageText } = await import('@/chat_to_call/new_livechat/graph');
  const { activeNewLiveChatSessionStore } = await import('@/chat_to_call/new_livechat/contextStore');

  let messages: BaseMessage[] = [
    new AIMessage(
      'Hi, this is Alex, here to answer every query about your book! Are you a published author or a first-time author?'
    ),
  ];
  let stage = 'DISCOVERY_PACING';
  let track: string | null = null;
  const turns: Array<{ user: string; ai: string; stage: string; track: string | null }> = [];

  for (const userText of spec.chatTurns) {
    messages.push(new HumanMessage(userText));
    const result = await activeNewLiveChatSessionStore.run(
      {
        sessionId,
        latestUserMessage: userText,
        advisorName: 'Alex',
        immediateCallConsent: false,
        dryRunDisableExternalCalls: true,
      },
      async () =>
        newLiveChatGraph.invoke({
          messages,
          conversationStage: stage,
          serviceTrack: track as any,
        })
    );
    const outMessages = (result.messages || []) as BaseMessage[];
    const lastAi = [...outMessages].reverse().find((m) => m._getType() === 'ai');
    stage = String(result.conversationStage || stage);
    track = (result.serviceTrack as string | null) ?? track;
    messages = outMessages;
    turns.push({ user: userText, ai: extractMessageText(lastAi) || '', stage, track });
  }

  return { messages, stage, track, turns };
}

async function prepareHandoffDynamicVariables(spec: E2EScenarioSpec, messages: BaseMessage[], finalTrack: string | null) {
  const { formatChatMessagesTranscript } = await import('@/lib/leadContextBuilder');
  const { analyzeChatPricingContinuity } = await import('@/lib/chatToCall/pricingContinuity');
  const { buildScenarioCallCopy } = await import('@/lib/callGreetingBuilder');

  const rawMsgs = spec.fixedChatMessages || messages.map((m) => ({
    role: m._getType() === 'human' ? 'user' : 'assistant',
    content: typeof m.content === 'string' ? m.content : JSON.stringify(m.content),
  }));

  const transcript = formatChatMessagesTranscript(rawMsgs, spec.authorName, 'Alex');
  const writingStage =
    finalTrack === 'AUDIOBOOK'
      ? 'audiobook'
      : finalTrack === 'MARKETING_DISTRIBUTION'
        ? 'marketing'
        : finalTrack === 'GHOSTWRITING'
          ? 'ghostwriting'
          : 'manuscript_ready';
  const pricing = analyzeChatPricingContinuity(`${transcript} ${writingStage}`, true);
  const scenarioCopy = buildScenarioCallCopy({
    scenario: 'live_chat',
    firstName: spec.authorName,
    advisorName: 'Alex',
    bookTopic: spec.bookTopicFallback,
    writingStage,
    hasPriorChat: true,
  });

  const lastUserMsg = spec.chatTurns[spec.chatTurns.length - 1] || '';
  const summary = `Author ${spec.authorName} chatted with Alex about ${spec.bookTopicFallback} (track=${pricing.serviceTrack}).`;

  const dynamicVariables: Record<string, string> = {
    advisor_name: 'Alex',
    author_name: spec.authorName,
    author_phone: spec.authorPhone,
    author_email: spec.authorEmail,
    book_topic: spec.bookTopicFallback,
    writing_stage: writingStage,
    service_track: pricing.serviceTrack,
    recommended_package: pricing.resolvedPackage,
    last_user_message: lastUserMsg,
    chat_summary: summary,
    full_chat_transcript: transcript,
    chat_history: transcript,
    opening_greeting: scenarioCopy.openingGreeting,
    chat_pricing_continuity_note: pricing.chatPricingContinuityNote,
    discount_given_in_chat: pricing.discountGivenInChat ? 'true' : 'false',
    quoted_plan_price: pricing.quotedPlanPrice,
    quoted_plan_name: pricing.quotedPlanName,
    call_direction: 'outbound',
    found: 'true',
    company: 'Marketing And Publishing House LLC',
    last_completed_stage: 'chat_handoff',
    last_summary: summary,
    context: `[Call Objective]: ${scenarioCopy.objectiveNote}\n\n[Live Chat Transcript]:\n${transcript}`,
    recent_calls_context: 'Initial outbound follow-up immediately from website live chat session.',
    last_outcome: 'chat_handoff',
    kickstarter_price: '$699',
    nationwide_price: '$999',
    global_price: '$1,799',
  };

  const snapshot: E2EContextSnapshot = {
    serviceTrack: pricing.serviceTrack,
    discountGivenInChat: dynamicVariables.discount_given_in_chat,
    quotedPlanName: pricing.quotedPlanName,
    quotedPlanPrice: pricing.quotedPlanPrice,
    recommendedPackage: pricing.resolvedPackage,
    writingStage,
    bookTopic: spec.bookTopicFallback,
    transcript,
  };

  return { dynamicVariables, snapshot };
}

// Old Sarah agent names first, then the Alex billing agent's names.
const BILLING_TOOL_NAMES = ['create_invoice', 'check_invoice_status', 'create_payment_link', 'check_payment_status', 'send_onboarding_forms'];

/** Tool ids on the agent workflow that are NOT billing tools (these stay mocked in real-billing mode). */
async function resolveNonBillingToolIds(apiKey: string): Promise<string[]> {
  const agent = await elFetch(apiKey, `/v1/convai/agents/${AGENT_ID}`);
  const ids = new Set<string>(agent.data?.conversation_config?.agent?.prompt?.tool_ids || []);
  for (const n of Object.values(agent.data?.workflow?.nodes || {}) as any[]) for (const t of n.additional_tool_ids || []) ids.add(t);
  const keep: string[] = [];
  for (const id of ids) {
    const t = await elFetch(apiKey, `/v1/convai/tools/${id}`);
    if (!BILLING_TOOL_NAMES.includes(t.data?.tool_config?.name)) keep.push(id);
  }
  return keep;
}

async function createElevenLabsSimulationTest(
  apiKey: string,
  spec: E2EScenarioSpec,
  dynamicVariables: Record<string, string>
): Promise<string> {
  const basePayload = {
    type: 'simulation',
    name: `[E2E] ${spec.id}: ${spec.title.slice(0, 70)}`,
    dynamic_variables: dynamicVariables,
    chat_history: [],
    simulation_scenario: spec.voiceCallerPersona,
    simulation_max_turns: spec.maxTurns || 12,
    simulated_user_model: 'gemini-2.5-flash',
    success_conditions: spec.successConditions,
    tool_mock_config: spec.realBillingTools
      ? { mocking_strategy: 'selected', fallback_strategy: 'call_real_tool', mocked_tool_ids: await resolveNonBillingToolIds(apiKey) }
      : { mocking_strategy: 'all', fallback_strategy: 'raise_error' },
  };

  if (spec.toolMocks) {
    const fetcher = (endpoint: string) => elFetch(apiKey, endpoint);
    Object.assign(basePayload, { tool_mock_overrides: await resolveToolMockOverrides(fetcher, AGENT_ID, spec.toolMocks) });
  }

  let res = await elFetch(apiKey, '/v1/convai/agent-testing/create', {
    method: 'POST',
    body: JSON.stringify(basePayload),
  });
  if (!res.ok && res.status === 422 && /tool_mock_config|mocking_strategy/i.test(res.raw)) {
    res = await elFetch(apiKey, '/v1/convai/agent-testing/create', {
      method: 'POST',
      body: JSON.stringify({
        ...basePayload,
        tool_mock_config: { mocking_strategy: 'none', fallback_strategy: 'raise_error', mocked_tool_ids: [] },
      }),
    });
  }
  if (!res.ok || !res.data?.id) {
    throw new Error(`POST /v1/convai/agent-testing/create failed (${res.status}): ${res.raw}`);
  }
  return String(res.data.id);
}

async function pollTestInvocation(apiKey: string, invocationId: string): Promise<any> {
  const deadline = Date.now() + 540_000;
  while (Date.now() < deadline) {
    const res = await elFetch(apiKey, `/v1/convai/test-invocations/${invocationId}`);
    if (!res.ok) {
      throw new Error(`GET /v1/convai/test-invocations/${invocationId} failed (${res.status}): ${res.raw}`);
    }
    const runs: any[] = res.data?.test_runs || [];
    const stillRunning = runs.some((r) => ['pending', 'in_progress', 'running'].includes(String(r.status || 'pending')));
    if (runs.length > 0 && !stillRunning) {
      return res.data;
    }
    await new Promise((r) => setTimeout(r, 4000));
  }
  throw new Error(`Timed out polling test invocation ${invocationId}`);
}

function parseSimulationRun(testRun: any): E2ESimulationResult {
  const responses: any[] = testRun?.agent_responses || [];
  const toolCalls: string[] = [];
  const toolCallArgs: Array<{ name: string; raw: string }> = [];
  const workflowTransitions: string[] = [];
  const visitedNodeIds: string[] = [];

  const transcript = responses.map((r: any) => {
    const nodeId = r?.agent_metadata?.workflow_node_id ? String(r.agent_metadata.workflow_node_id) : undefined;
    if (nodeId && !visitedNodeIds.includes(nodeId)) {
      visitedNodeIds.push(nodeId);
    }
    const called: string[] = [];
    if (Array.isArray(r?.tool_calls)) {
      for (const tc of r.tool_calls) {
        const name = String(tc?.tool_name || tc?.name || tc?.tool_id || 'unknown');
        if (tc?.type === 'workflow' || name.startsWith('notify_condition')) {
          workflowTransitions.push(name);
        } else {
          called.push(name);
          toolCalls.push(name);
          toolCallArgs.push({ name, raw: JSON.stringify(tc) });
        }
      }
    }
    return {
      role: (r?.role === 'user' ? 'user' : 'agent') as 'agent' | 'user',
      message: String(r?.message || '').trim(),
      nodeId,
      toolCalls: called,
    };
  });

  return {
    transcript,
    toolCalls,
    toolCallArgs,
    workflowTransitions,
    visitedNodeIds,
    status: String(testRun?.status || 'unknown'),
    conditionResult: testRun?.condition_result?.result || null,
  };
}

function buildMarkdownReport(
  results: Array<{ spec: E2EScenarioSpec; snapshot: E2EContextSnapshot; sim: E2ESimulationResult; checks: E2ECheckResult[] }>
): string {
  const totalChecks = results.reduce((acc, r) => acc + r.checks.length, 0);
  const passedChecks = results.reduce((acc, r) => acc + r.checks.filter((c) => c.ok).length, 0);
  const lines: string[] = [
    `# ElevenLabs End-to-End Test Report (\`${AGENT_ID}\`)`,
    '',
    `**Overall Score**: **${passedChecks}/${totalChecks}** local assertions passed across **${results.length}** End-to-End scenarios.`,
    '',
  ];

  for (const r of results) {
    const scPass = r.checks.filter((c) => c.ok).length;
    lines.push(`## ${r.spec.id}: ${r.spec.title} (${scPass}/${r.checks.length})`);
    lines.push(`- **Prepared Handoff**: \`service_track=${r.snapshot.serviceTrack}\`, \`quoted_plan_price=${r.snapshot.quotedPlanPrice}\`, \`discount_given_in_chat=${r.snapshot.discountGivenInChat}\``);
    lines.push(`- **ElevenLabs Test Run Status**: \`${r.sim.status}\` | **Visited Nodes**: ${r.sim.visitedNodeIds.map((id) => `\`${id}\``).join(' -> ')}`);
    lines.push(`- **Tools Invoked**: ${r.sim.toolCalls.length ? r.sim.toolCalls.map((t) => `\`${t}\``).join(', ') : '_None_'}`);
    lines.push('');
    for (const c of r.checks) {
      lines.push(`- ${c.ok ? 'PASS' : 'FAIL'}: ${c.label}${c.detail ? ` (${c.detail.replace(/\r?\n/g, ' ').slice(0, 140)})` : ''}`);
    }
    lines.push('');
    lines.push('### Simulated Voice Call Transcript');
    for (const t of r.sim.transcript) {
      const nodeTag = t.nodeId ? ` [${t.nodeId}]` : '';
      const toolTag = t.toolCalls && t.toolCalls.length ? ` [TOOLS: ${t.toolCalls.join(', ')}]` : '';
      if (t.message || toolTag) {
        lines.push(`- **${t.role.toUpperCase()}**${nodeTag}${toolTag}: ${t.message}`);
      }
    }
    lines.push('');
  }
  return lines.join('\n');
}

async function main() {
  const apiKey = process.env.ELEVENLABS_API_KEY;
  if (!apiKey) throw new Error('Missing ELEVENLABS_API_KEY in .env.local / .env');

  const onlyArg = process.argv.find((a) => a.startsWith('--only='))?.split('=')[1];
  const reportOut = process.argv.find((a) => a.startsWith('--report='))?.split('=')[1];
  const keepTests = process.argv.includes('--keep-tests');
  const onlyList = onlyArg ? onlyArg.split(',').map((s) => s.trim()).filter(Boolean) : [];
  const selected = onlyList.length ? E2E_SCENARIOS.filter((s) => onlyList.includes(s.id)) : E2E_SCENARIOS;
  if (!selected.length) throw new Error(`No scenario matched --only=${onlyArg}`);

  const connectDB = (await import('@/lib/mongodb')).default;
  const ChatLogModel = (await import('@/models/ChatLog')).default;
  const LeadModel = (await import('@/models/Lead')).default;
  await connectDB();

  const createdSessionIds: string[] = [];
  const createdElTestIds: string[] = [];
  const testEmails = selected.map((s) => s.authorEmail);
  let exitCode = 0;
  // Cleanup must only ever touch records created by THIS run (scenario emails can be real addresses).
  const runStartedAt = new Date();

  try {
    const prepared: Array<{ spec: E2EScenarioSpec; snapshot: E2EContextSnapshot; testId: string }> = [];

    for (const spec of selected) {
      console.log(`\n=== Preparing ${spec.id}: ${spec.title} ===`);
      const sessionId = `eval_e2e_${spec.id.toLowerCase()}_${Date.now()}`;
      createdSessionIds.push(sessionId);

      const chat = spec.fixedChatMessages
        ? { messages: [] as BaseMessage[], track: null as string | null, turns: [] as Array<{ user: string; ai: string }> }
        : await runLiveChatPhase(spec, sessionId);
      for (const t of chat.turns) console.log(`  CHAT USER: ${t.user}\n  CHAT ALEX: ${t.ai.replace(/\n+/g, ' / ')}`);
      const { dynamicVariables, snapshot } = await prepareHandoffDynamicVariables(spec, chat.messages, chat.track);
      if (spec.prepareVariables) Object.assign(dynamicVariables, await spec.prepareVariables());
      console.log(
        `[Phase 1+2 Handoff] chatTrack=${chat.track} -> service_track=${snapshot.serviceTrack} | price=${snapshot.quotedPlanPrice} | discount=${snapshot.discountGivenInChat}`
      );

      const testId = await createElevenLabsSimulationTest(apiKey, spec, dynamicVariables);
      createdElTestIds.push(testId);
      console.log(`[Phase 3 Created ElevenLabs Test] ${testId}`);
      prepared.push({ spec, snapshot, testId });
    }

    console.log(`\nRunning ${prepared.length} test(s) against ElevenLabs agent ${AGENT_ID}...`);
    const runRes = await elFetch(apiKey, `/v1/convai/agents/${AGENT_ID}/run-tests`, {
      method: 'POST',
      body: JSON.stringify({
        tests: prepared.map((p) => ({ test_id: p.testId })),
        repeat_count: 1,
      }),
    });
    if (!runRes.ok || !runRes.data?.id) {
      throw new Error(`POST /v1/convai/agents/${AGENT_ID}/run-tests failed (${runRes.status}): ${runRes.raw}`);
    }

    const invocationId = String(runRes.data.id);
    console.log(`Polling ElevenLabs invocation ${invocationId}...`);
    const invocation = await pollTestInvocation(apiKey, invocationId);
    const testRuns: any[] = invocation.test_runs || [];

    const summaryRows: Array<{ spec: E2EScenarioSpec; snapshot: E2EContextSnapshot; sim: E2ESimulationResult; checks: E2ECheckResult[] }> = [];

    for (const p of prepared) {
      const matchedRun = testRuns.find((r) => r.test_id === p.testId) || testRuns[summaryRows.length];
      const sim = parseSimulationRun(matchedRun);
      if (process.env.E2E_RAW_DIR) {
        // Debug aid: keep the untouched ElevenLabs test result next to the parsed transcript.
        (await import('fs')).writeFileSync(`${process.env.E2E_RAW_DIR}/${p.spec.id}.json`, JSON.stringify(matchedRun, null, 2));
      }
      console.log(`\n--------------------------------------------------------------------`);
      console.log(`${p.spec.id}: ${p.spec.title} | EL status=${sim.status} | nodes=${sim.visitedNodeIds.join(' -> ')}`);
      for (const t of sim.transcript) {
        const tag = t.toolCalls && t.toolCalls.length ? ` [TOOLS: ${t.toolCalls.join(', ')}]` : '';
        if (t.message || tag) {
          console.log(`  ${t.role.toUpperCase()}${tag}: ${t.message}`);
        }
      }

      const checks = [...p.spec.checkContext(p.snapshot), ...p.spec.checkVoice(p.snapshot, sim), ...ackChecks(sim)];
      for (const c of checks) {
        console.log(`  [${c.ok ? 'PASS' : 'FAIL'}] ${c.label}${c.detail ? ` -> ${c.detail}` : ''}`);
      }
      summaryRows.push({ spec: p.spec, snapshot: p.snapshot, sim, checks });
    }

    if (reportOut) {
      fs.writeFileSync(reportOut, buildMarkdownReport(summaryRows), 'utf8');
      console.log(`\nReport written to ${reportOut}`);
    }

    const failedCount = summaryRows.reduce((acc, r) => acc + r.checks.filter((c) => !c.ok).length, 0);
    const totalCount = summaryRows.reduce((acc, r) => acc + r.checks.length, 0);
    console.log(`\nOVERALL E2E SCORE: ${totalCount - failedCount}/${totalCount} assertions passed.`);
    if (failedCount > 0) exitCode = 1;
  } catch (err) {
    console.error('E2E ERROR:', err);
    exitCode = 1;
  } finally {
    if (!keepTests) {
      await Promise.all(
        createdElTestIds.map((id) => elFetch(apiKey, `/v1/convai/agent-testing/${id}`, { method: 'DELETE' }).catch(() => {}))
      );
    }
    await ChatLogModel.deleteMany({ senderPsid: { $in: createdSessionIds } }).catch(() => {});
    await LeadModel.deleteMany({ email: { $in: testEmails }, createdAt: { $gte: runStartedAt } }).catch(() => {});
  }

  process.exit(exitCode);
}

main();
