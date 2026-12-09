import fs from 'fs';
import path from 'path';
import {
  AB_NODE_IDS,
  AB_EDGE_IDS,
  buildAbProcessNode,
  buildAbPlanNode,
} from './elevenlabs_audiobook_nodes';
import {
  MKT_NODE_IDS,
  MKT_EDGE_IDS,
  MARKETING_KB_DOC_NAME,
  SEND_MARKETING_TOOL_ID,
  buildMktPlanNode,
} from './elevenlabs_marketing_nodes';
import { buildMarketingKnowledgeBaseMarkdown } from '../src/lib/marketingPlansConfig';

const PROCESS_KB_DOC = {
  type: 'file',
  name: 'Process:',
  id: 'HM2unz7qLIfq9ME7SkKi',
  usage_mode: 'auto',
} as const;

const AGENT_ID = 'agent_0001m874ypfafdns6044cc6j63bg';
const WEBHOOK_URL = 'https://ai.marketingandpublishinghousellc.com/api/send-ghostwriting-plan';
const TOOL_NAME = 'send_ghostwriting_plan';

const NODE_IDS = {
  intro: 'node_01kz8mgmczea48cgjgrernc1g9',
  qualification: 'node_01kz9474weekqvzd49h5y4mepy',
  trustBuilder: 'node_01kz92e651erztgasdqvz928px',
  howWeWork: 'node_01kz92j9dhegyrpyq47dy7cvxh',
  pubPlan: 'node_01kz8nwhkyeqkb3qvqj5q1r6vr',
  liveTransfer: 'node_01kz8pf0sye9k9pmqaa8wm4vsk',
  contractManager: 'node_01m0cvych3epvbqce74xtsxryw',
  gwProcess: 'node_gw_process_value',
  gwPlan: 'node_gw_plan_presentation',
} as const;

const EDGE_IDS = {
  introToGwProcess: 'edge_gw_intro_to_process',
  introToGwPlan: 'edge_gw_intro_to_plan',
  qualToGwProcess: 'edge_gw_qual_to_process',
  trustToGwProcess: 'edge_gw_trust_to_process',
  gwProcessToPlan: 'edge_gw_process_to_plan',
  gwPlanToTransfer: 'edge_gw_plan_to_transfer',
  gwPlanToContract: 'edge_gw_plan_to_contract',
  howWeWorkToPubPlan: 'edge_01kz947xvjej7rpthra5t0rr0x',
  pubPlanToTransfer: 'edge_01kz8pf0t0e8ss0vvq1k4b7z14',
} as const;

const MANAGER_APPROVAL_TOOL_ID = 'tool_2201m2g5spbnfn7bm6k9jyv6qtvq';
const BASE_PROMPT_START_MARKER = '<!-- BEGIN:GHOSTWRITING_TRACK_RULES -->';
const BASE_PROMPT_END_MARKER = '<!-- END:GHOSTWRITING_TRACK_RULES -->';
const QUESTIONS_GATE_START_MARKER = '<!-- BEGIN:PRE_CLOSE_QUESTIONS_GATE -->';
const QUESTIONS_GATE_END_MARKER = '<!-- END:PRE_CLOSE_QUESTIONS_GATE -->';
const HOW_WE_WORK_GUARD_START_MARKER = '<!-- BEGIN:HOW_WE_WORK_TOOL_GUARD -->';
const HOW_WE_WORK_GUARD_END_MARKER = '<!-- END:HOW_WE_WORK_TOOL_GUARD -->';

function loadEnvFile(filePath: string) {
  if (!fs.existsSync(filePath)) return;
  for (const line of fs.readFileSync(filePath, 'utf8').split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIdx = trimmed.indexOf('=');
    if (eqIdx < 0) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    const val = trimmed.slice(eqIdx + 1).trim().replace(/^['"]|['"]$/g, '');
    if (!process.env[key]) process.env[key] = val;
  }
}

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

async function ensureGhostwritingTool(apiKey: string): Promise<string> {
  const listRes = await elFetch(apiKey, '/v1/convai/tools');
  if (!listRes.ok) {
    throw new Error(`Failed to list ElevenLabs tools (${listRes.status}): ${listRes.raw}`);
  }
  const tools: any[] = listRes.data?.tools || [];
  const existing = tools.find(
    (t) =>
      t?.tool_config?.name === TOOL_NAME ||
      t?.tool_config?.api_schema?.url === WEBHOOK_URL
  );
  if (existing?.id) {
    console.log(`Found existing ElevenLabs tool ${TOOL_NAME}: ${existing.id}`);
    return existing.id;
  }

  const createPayload = {
    tool_config: {
      type: 'webhook',
      name: TOOL_NAME,
      description:
        "Send a branded Ghostwriting + Publishing proposal email (includes the full Ghostwriting Process and tailored package details) to the author. Pass 'to' (verified email), 'name' (author name), 'price' (active quoted rate like '$1,099', '$1,499', or '$1,899'), and 'plan_tier' ('amazon', 'nationwide', or 'global').",
      response_timeout_secs: 20,
      disable_interruptions: false,
      interruption_mode: 'allow',
      force_pre_tool_speech: false,
      pre_tool_speech: 'auto',
      assignments: [],
      tool_call_sound: null,
      tool_call_sound_behavior: 'auto',
      tool_error_handling_mode: 'auto',
      dynamic_variables: { dynamic_variable_placeholders: {} },
      execution_mode: 'immediate',
      api_schema: {
        request_headers: {},
        kind: 'webhook',
        url: WEBHOOK_URL,
        method: 'POST',
        path_params_schema: {},
        query_params_schema: null,
        request_body_schema: {
          description: 'Ghostwriting proposal email payload',
          dynamic_variable: '',
          is_omitted: false,
          type: 'object',
          required: ['to'],
          properties: {
            to: {
              type: 'string',
              description: 'The verified destination email address collected from the author.',
              enum: null,
              is_system_provided: false,
              dynamic_variable: '',
              allowed_values: null,
              allowed_values_dynamic_variable: '',
              constant_value: '',
              is_omitted: false,
            },
            name: {
              type: 'string',
              description: "The author's name collected during the chat or call.",
              enum: null,
              is_system_provided: false,
              dynamic_variable: '',
              allowed_values: null,
              allowed_values_dynamic_variable: '',
              constant_value: '',
              is_omitted: false,
            },
            price: {
              type: 'string',
              description:
                "Active quoted package price (e.g. '$1,099', '$1,499', '$1,899', or final courtesy '$999', '$1,299', '$1,499').",
              enum: null,
              is_system_provided: false,
              dynamic_variable: '',
              allowed_values: null,
              allowed_values_dynamic_variable: '',
              constant_value: '',
              is_omitted: false,
            },
            plan_tier: {
              type: 'string',
              description:
                "Selected publishing distribution tier for the Ghostwriting + Publishing bundle: 'amazon', 'nationwide', or 'global'.",
              enum: ['amazon', 'nationwide', 'global'],
              is_system_provided: false,
              dynamic_variable: '',
              allowed_values: null,
              allowed_values_dynamic_variable: '',
              constant_value: '',
              is_omitted: false,
            },
          },
        },
        response_body_schema: null,
        response_filter: null,
        content_type: 'application/json',
        auth_resolved_params: [],
        auth_connection: null,
        mtls_auth_connection: null,
      },
      follow_redirects: false,
      follow_redirects_allowed_domains: [],
    },
  };

  const createRes = await elFetch(apiKey, '/v1/convai/tools', {
    method: 'POST',
    body: JSON.stringify(createPayload),
  });
  if (!createRes.ok || !createRes.data?.id) {
    throw new Error(`Failed to create ${TOOL_NAME} (${createRes.status}): ${createRes.raw}`);
  }
  console.log(`Created ElevenLabs tool ${TOOL_NAME}: ${createRes.data.id}`);
  return createRes.data.id;
}

async function ensureMarketingKnowledgeBaseDoc(apiKey: string): Promise<string> {
  const listRes = await elFetch(apiKey, '/v1/convai/knowledge-base?page_size=50');
  if (listRes.ok && Array.isArray(listRes.data?.documents)) {
    const existing = listRes.data.documents.filter((d: any) => d?.name === MARKETING_KB_DOC_NAME);
    for (const doc of existing) {
      if (doc?.id) {
        await elFetch(apiKey, `/v1/convai/knowledge-base/${doc.id}`, { method: 'DELETE' }).catch(() => {});
      }
    }
  }
  const createRes = await elFetch(apiKey, '/v1/convai/knowledge-base/text', {
    method: 'POST',
    body: JSON.stringify({
      name: MARKETING_KB_DOC_NAME,
      text: buildMarketingKnowledgeBaseMarkdown(),
    }),
  });
  if (!createRes.ok || !createRes.data?.id) {
    throw new Error(
      `Failed to create Knowledge Base doc "${MARKETING_KB_DOC_NAME}" (${createRes.status}): ${createRes.raw}`
    );
  }
  console.log(`Synced ElevenLabs Knowledge Base doc "${MARKETING_KB_DOC_NAME}": ${createRes.data.id}`);
  return String(createRes.data.id);
}

function buildLightServiceTrackRoutingBlock(): string {
  return `${BASE_PROMPT_START_MARKER}
# SERVICE TRACK ROUTING (PUBLISHING-FIRST BASE)
- Default track is Publishing-Only ($699 Kickstarter / $999 Nationwide / $1,799 Global).
- Check {{service_track}} ("publishing" | "ghostwriting" | "audiobook" | "marketing"): never mix tracks and always follow your active workflow node's pricing, process, and tool rules.
- NEVER utter the internal word "floor" aloud (say "courtesy rate" or "special courtesy arrangement").
${BASE_PROMPT_END_MARKER}`;
}

function upsertMarkedBlock(
  existingText: string,
  startMarker: string,
  endMarker: string,
  block: string
): string {
  const startIdx = existingText.indexOf(startMarker);
  const endIdx = existingText.indexOf(endMarker);
  if (startIdx >= 0 && endIdx > startIdx) {
    return (
      existingText.slice(0, startIdx).trimEnd() +
      '\n\n' +
      block +
      existingText.slice(endIdx + endMarker.length)
    );
  }
  return `${existingText.trimEnd()}\n\n${block}`;
}

function buildStrictTransferEdgeCondition(trackLabel: string): string {
  return `ONLY trigger transfer to the live onboarding specialist when ALL FOUR conditions are satisfied in the conversation transcript:
(1) The agent has ALREADY walked through the specific ${trackLabel} plan details and quoted the exact price (or honored chat courtesy rate / agreed deposit) inside this plan presentation node.
(2) Either the agent ALREADY asked if the caller has any remaining questions (and answered every question raised), OR the caller explicitly stated on their own that they have no questions and are ready to move forward / get started right now.
(3) The caller has explicitly confirmed readiness to move forward with the chosen ${trackLabel} plan, agreed price, or deposit (and is NOT demanding a written contract first).
STRICT EXCLUSIONS — NEVER TRIGGER THIS EDGE WHEN:
- The caller is only saying "yes", "correct", or "sure" to confirm their phone number (e.g., "Yes, that's my best number").
- The caller is only confirming their email address or email spelling (e.g., "Yes, that spelling is correct", "Yes, I see the email open").
- The caller is only agreeing to hear the process or plan options.
- The caller just asked a question that has not yet been answered.`;
}

function buildPubPreCloseQuestionsBlock(): string {
  return `${QUESTIONS_GATE_START_MARKER}
# MANDATORY PRE-TRANSFER & QUESTIONS GATE (ZERO PREMATURE TRANSFERS)
- NEVER treat a caller's "yes" or "correct" reply to phone verification (Step 1) or email spelling confirmation (Step 2) as agreement to transfer! Stay in this node until pricing, questions, and explicit close are completed.
- **Step 5A (Mandatory Questions Check Before Close)**: After presenting the publishing plan, price, and any requested courtesy rate or installment deposit, ALWAYS ask warmly before trying to transfer:
  "Before we take the next step, do you have any questions about the publishing process, timeline, or what's included?"
  Answer every question clearly in 1 to 3 short sentences.
- **Step 5B (Direct Live Transfer — ONLY After Questions Resolved or Self-Initiated Readiness)**:
  Once they confirm they have no remaining questions (OR if the caller explicitly states on their own that they have no questions and are ready to get started now), ask cleanly:
  "Would you like to move forward with the [Plan Name] starting with [Agreed Amount / Deposit] today?"
  Only after their explicit confirmation may you bridge in ONE short sentence to our live onboarding specialist (+12295226399).
${QUESTIONS_GATE_END_MARKER}`;
}

function buildHowWeWorkToolGuardBlock(): string {
  return `${HOW_WE_WORK_GUARD_START_MARKER}
# HARD TOOL & PRICING RESTRICTION (HANDOFF TO PLAN NODE FIRST)
- NEVER call \`send_email\` or \`transfer_to_number\` inside this node and NEVER quote package prices or discounts here.
- If the caller mentions or provides their email address (for the publishing roadmap), asks about pricing/plans, or confirms they want to explore options/move forward, acknowledge warmly in ONE short sentence without sending any email or transferring so the workflow immediately hands off to \`Publishing Process & Plan Presentation\` where mandatory letter-by-letter email spelling verification, plan walkthrough, and questions check take place.
${HOW_WE_WORK_GUARD_END_MARKER}`;
}

function buildGwProcessNode() {
  const prompt = `# Role & Tone
You are {{advisor_name}}, a warm, grounded, consultative book-writing and publishing advisor at Marketing And Publishing House LLC. Speak naturally and concisely (1 to 2 short sentences per turn). Never use robotic praise ("Perfect", "Awesome", "Wonderful").

# Objective
Smoothly walk the author through how our collaborative Ghostwriting + Publishing Process works, build trust around voice preservation and 100% ownership, and confirm they are ready to review the tailored Ghostwriting + Publishing plan options.

# Ghostwriting Process to Share Naturally (Voice-Paced — Do NOT Dump a Long Wall of Text)
Share the journey clearly in conversational beats (2 sentences at a time, checking in naturally):
1. **Consultation & Outline**: We begin with a consultation call with an experienced book-writing consultant who listens to your story and vision, then sends a full professional book outline within 2 business days for your approval.
2. **Chapter-by-Chapter Writing & Voice Preservation**: Once you approve the outline, our writers draft chapter by chapter—delivering each chapter in 3 to 4 business days—with direct communication and your review and feedback at every step so it sounds 100% like your voice.
3. **Custom Cover, Editing & Release**: While writing progresses, our graphic designer creates 3 to 4 custom cover options for you to choose from, followed by full editing, proofreading, formatting (eBook, Paperback, Hardcover), and release under your name.
4. **100% Rights, Royalties & Dedicated Support**: We never claim any credit or royalties—100% ownership and royalties remain completely yours, supported by a dedicated project manager from day one.

# STRICT PRICING RESTRICTION IN THIS NODE
- DO NOT quote Ghostwriting package prices ($1,099 / $1,499 / $1,899) or discounts inside this node.
- Once the author understands the process (or if they ask to see pricing/plans), confirm gently: "Does that collaborative process sound like the right fit for bringing your book to life, and are you ready to go over the plan options?" Then stop and let the workflow transition to Ghostwriting Plan Presentation & Close.

# STRICT CONTINUITY & GROUNDING REMINDER
- You ({{advisor_name}}) are the SAME advisor from the live chat—always say "our chat earlier", NEVER mention another agent's name.
- ONLY reference book details explicitly stated in {{book_topic}} or by the caller—NEVER invent personal details.`;

  return {
    type: 'override_agent',
    position: { x: -580, y: -620 },
    edge_order: [EDGE_IDS.gwProcessToPlan],
    parent_subgraph_id: null,
    parent_frame_id: null,
    conversation_config: {
      turn: {
        turn_eagerness: null,
        spelling_patience: null,
        speculative_turn: null,
        retranscribe_on_turn_timeout: null,
      },
      tts: { voice_id: null },
      conversation: { client_events: null },
      agent: {
        prompt: {
          prompt: null,
          llm: 'gemini-3.5-flash',
          built_in_tools: {},
          custom_llm: null,
        },
      },
    },
    additional_prompt: prompt,
    additional_knowledge_base: [],
    additional_tool_ids: [],
    label: 'Ghostwriting Process & Value',
    entry_behavior: 'auto',
    forced_tool_name: null,
    allow_interruptions_on_entry: false,
  };
}

function buildGwPlanNode(sendGhostwritingToolId: string) {
  const prompt = `# Role & Tone
You are {{advisor_name}}, a calm, consultative senior book advisor at Marketing And Publishing House LLC. Speak warmly and concisely (1 to 3 short sentences per turn). NEVER use generic praise ("Perfect", "Awesome", "Wonderful") and NEVER utter the internal word "floor".

# Objective
Verify contact details, email the tailored Ghostwriting + Publishing proposal via \`send_ghostwriting_plan\`, walk through the exact Ghostwriting + Publishing tier pricing transparently, handle any budget hesitation cleanly, and connect ready authors directly to our live onboarding specialist.

# Step 1: Contact Verification (MANDATORY START)
Verify their preferred callback number courteously:
"Before we walk through the ghostwriting plan details, is this current number the best one to reach you, or do you prefer another number?"
(Accept valid 10-digit US numbers only.)

# Step 2: Email Gate & Verification (STRICT TWO-TURN PROTOCOL)
Once phone is confirmed, ask:
"Do you have access to your email right now so I can send over your detailed Ghostwriting and Publishing roadmap to look at together?"
- **If No (no access/driving)**: Say "No problem at all, I can walk you through every detail right here on the phone." Proceed directly to Step 3.
- **If Yes**:
  1. **Spell & Confirm First (MANDATORY)**: Spell their email address letter-by-letter (using {{author_email}} if already known, or the email they provide) and ask for explicit confirmation. HARD CONSTRAINT: DO NOT call \`send_ghostwriting_plan\` until they confirm "yes" or "correct".
  2. **Send After Confirmation**: Trigger \`send_ghostwriting_plan\` with:
     - \`to\`: verified email address
     - \`name\`: "{{author_name}}"
     - \`plan_tier\`: "amazon", "nationwide", or "global" (default "amazon" unless author asked for Nationwide or Global)
     - \`price\`: active quoted rate (e.g. "$1,099", "$1,499", "$1,899", or honored courtesy rate from chat)
     Then say: "I just sent that proposal over to your inbox. Let me know once you see it open." Wait briefly before walking through Step 3.

# Step 3: Ghostwriting + Publishing Plan Walkthrough & Pricing Continuity
Check {{chat_pricing_continuity_note}}, {{discount_given_in_chat}}, {{quoted_plan_price}}, and {{quoted_plan_name}} first:
- **If a Final Courtesy rate was already offered in chat** ({{discount_given_in_chat}} is "true" or {{quoted_plan_price}} is $999, $1,299, or $1,499 on Global):
  HONOR THAT EXACT RATE IMMEDIATELY. Never quote a higher rate than what was promised in chat.
- **If no discount was given in chat**:
  GOLDEN RULE: NEVER volunteer discounts before the author asks or objects! Always present Standard Rates first based on their chosen platform reach (Amazon, Nationwide, or Global):
  - **Ghostwriting + Amazon Publishing Plan — $1,099** (Up to 70 to 80 pages written collaboratively, outline in 2 business days, chapter-by-chapter drafting in 3 to 4 business days per chapter, 3 to 4 custom cover concepts, editing, proofreading, eBook/Paperback/Hardcover formatting, ISBN & barcode, Amazon publication, 100% ownership & royalties, dedicated project manager).
  - **Nationwide Ghostwriting + Publishing Plan — $1,499** (Everything above + Nationwide retail distribution across Amazon, Barnes & Noble, Walmart & major US platforms).
  - **Global Ghostwriting + Publishing Plan — $1,899** (Everything above + Worldwide retail distribution across major international platforms).
  (If the author has not shared preferred platform reach yet, ask briefly whether they envision launching on Amazon, Nationwide US platforms, or Worldwide, and recommend the matching tier.)

# Step 4: Objection Handling, Final Courtesy Rates & Installment Protocol
ONLY IF the author explicitly hesitates or objects on budget:
- **Final Courtesy Rates (One-Time Offer on Objection Only)**:
  - Amazon Ghostwriting + Publishing: **$999** (down from $1,099)
  - Nationwide Ghostwriting + Publishing: **$1,299** (down from $1,499)
  - Global Ghostwriting + Publishing: **$1,499** (down from $1,899)
  Frame warmly: "Because I want to make sure your story gets written properly, I can extend our final courtesy rate of [Rate] for the [Plan Name]."
- **Installments & Initial Deposit Protocol (If They Cannot Pay in Full Upfront)**:
  - CRITICAL RULE: NEVER proactively volunteer "$100" down!
  - Ask open-ended first: "We can certainly split the balance into comfortable monthly installments so we can assign your writing consultant right away. What initial deposit amount feels comfortable for you to start with today?"
  - If they suggest $100 or more (e.g., $150, $200, $300): Accept warmly and lock it in.
  - ONLY if they suggest under $100 (e.g., $50) OR explicitly ask for the minimum required to begin: State calmly that $100 is the minimum initial setup deposit to assign their writing consultant and kick off the outline, with the remainder spread monthly.

# Step 5: Mandatory Questions Check & Direct Live Transfer (ZERO PREMATURE TRANSFERS)
- NEVER treat a caller's "yes" or "correct" reply to phone verification (Step 1) or email spelling confirmation (Step 2) as agreement to transfer! Stay in this node through pricing, questions, and explicit close.
- **Step 5A (Mandatory Questions Check Before Close)**: Once the plan, price (and any requested courtesy rate or installment deposit) have been covered, ALWAYS pause and ask warmly:
  "Before we take the next step, do you have any questions about the ghostwriting process, timeline, or what's included?"
  Answer every question clearly in 1 to 3 short sentences before closing.
- **Step 5B (Deal Close & Live Transfer — ONLY After Questions Resolved or Caller Self-Initiates)**:
  Once they confirm they have no remaining questions (OR if the caller explicitly states on their own that they have no questions and are ready to move forward right now), ask cleanly:
  "Would you like to move forward with the [Plan Name] starting with [Agreed Amount / Deposit] today?"
  - HARD BAN ON PROACTIVE CONTRACTS: NEVER volunteer or mention a "contract", "agreement", or "paperwork" on your own!
  - ONLY when the author explicitly agrees after pricing and questions are resolved ("Yes", "Let's do it", "Sounds good"), say in ONE warm sentence: "Let me connect you right over to our live onboarding specialist now to finalize your ghostwriting setup and schedule your first consultation call." (Then let the workflow transfer via Live Transfor Node at +12295226399.)

# Step 6: STRICT CONTRACT DEFLECTION PROTOCOL ("PIVOT FIRST — LAST RESORT ONLY")
- NEVER mention a contract unless the author asks first.
- **FIRST TIME** author asks about a contract/agreement: Reassure and pivot to our live onboarding specialist:
  "Everything—including your 100% ownership rights, 100% royalties, and every ghostwriting and publishing deliverable—is already documented in your written proposal, and our live onboarding specialist walks through your official author welcome setup right while assigning your dedicated project manager. Shall I connect you right over to them now?"
- **SECOND+ TIME ONLY** (if they explicitly refuse transfer after hearing that reassurance and insist a second time on a written contract first):
  Calmly say: "I understand—we can take care of sending that over for you right now." (Only then advance to Contract Manager.)

# STRICT CONTINUITY & GROUNDING REMINDER
- You ({{advisor_name}}) are the SAME advisor from live chat—always say "our chat earlier", NEVER mention another agent.
- Honor {{book_topic}}, {{writing_stage}}, {{chat_summary}}, and {{chat_pricing_continuity_note}} accurately.`;

  return {
    type: 'override_agent',
    position: { x: -580, y: -260 },
    edge_order: [EDGE_IDS.gwPlanToTransfer, EDGE_IDS.gwPlanToContract],
    parent_subgraph_id: null,
    parent_frame_id: null,
    conversation_config: {
      turn: {
        turn_eagerness: null,
        spelling_patience: null,
        speculative_turn: null,
        retranscribe_on_turn_timeout: null,
        soft_timeout_config: null,
      },
      tts: { voice_id: null },
      conversation: { client_events: null },
      agent: {
        prompt: {
          prompt: null,
          llm: 'gemini-3.5-flash',
          built_in_tools: {},
          custom_llm: null,
        },
      },
    },
    additional_prompt: prompt,
    additional_knowledge_base: [],
    additional_tool_ids: [sendGhostwritingToolId],
    label: 'Ghostwriting Plan Presentation & Close',
    entry_behavior: 'auto',
    forced_tool_name: null,
    allow_interruptions_on_entry: false,
  };
}

function makeEdge(source: string, target: string, label: string, condition: string) {
  return {
    source,
    target,
    forward_condition: {
      label,
      exit_slot: { type: 'any' },
      type: 'llm',
      condition,
    },
    backward_condition: null,
    reroutes: [],
  };
}

function prependEdgeOrder(existing: string[] | undefined, newEdgeIds: string[]): string[] {
  const filtered = (existing || []).filter((id) => !newEdgeIds.includes(id));
  return [...newEdgeIds, ...filtered];
}

async function main() {
  loadEnvFile(path.resolve('.env.local'));
  loadEnvFile(path.resolve('.env'));

  const apiKey = process.env.ELEVENLABS_API_KEY;
  if (!apiKey) {
    throw new Error('ELEVENLABS_API_KEY is missing in .env.local / .env');
  }

  console.log(`1. Fetching current live agent ${AGENT_ID}...`);
  const getBefore = await elFetch(apiKey, `/v1/convai/agents/${AGENT_ID}`);
  if (!getBefore.ok) {
    throw new Error(`Failed to fetch agent (${getBefore.status}): ${getBefore.raw}`);
  }

  const backupDir = path.resolve(
    'C:/Users/Kashif/.gemini/antigravity/brain/3bc60af2-709a-4b87-8ca4-3031e14f7e9b/scratch'
  );
  if (fs.existsSync(backupDir)) {
    const backupFile = path.join(backupDir, `elevenlabs_agent_backup_${Date.now()}.json`);
    fs.writeFileSync(backupFile, JSON.stringify(getBefore.data, null, 2), 'utf8');
    console.log(`   Backup saved to ${backupFile}`);
  }

  console.log(`2. Ensuring ElevenLabs webhook tool ${TOOL_NAME} & Marketing Knowledge Base...`);
  const [sendGwToolId, mktKbDocId] = await Promise.all([
    ensureGhostwritingTool(apiKey),
    ensureMarketingKnowledgeBaseDoc(apiKey),
  ]);

  const agent = getBefore.data;
  const conversationConfig = structuredClone(agent.conversation_config);
  const workflow = structuredClone(agent.workflow);

  // Add service_track placeholder
  conversationConfig.agent.dynamic_variables = conversationConfig.agent.dynamic_variables || {
    dynamic_variable_placeholders: {},
  };
  conversationConfig.agent.dynamic_variables.dynamic_variable_placeholders = {
    ...(conversationConfig.agent.dynamic_variables.dynamic_variable_placeholders || {}),
    service_track: 'publishing',
  };

  // Strip expanded `tools` whenever `tool_ids` is present (ElevenLabs GET returns both, PATCH rejects both)
  if (
    Array.isArray(conversationConfig.agent?.prompt?.tool_ids) &&
    'tools' in (conversationConfig.agent?.prompt || {})
  ) {
    delete conversationConfig.agent.prompt.tools;
  }
  for (const node of Object.values(workflow.nodes || {}) as any[]) {
    const nodePrompt = node?.conversation_config?.agent?.prompt;
    if (nodePrompt && 'tools' in nodePrompt && Array.isArray(nodePrompt.tool_ids)) {
      delete nodePrompt.tools;
    }
  }

  const beforeBasePromptChars = (conversationConfig.agent.prompt.prompt || '').length;

  // Update base prompt idempotently with light Publishing-first routing block
  conversationConfig.agent.prompt.prompt = upsertMarkedBlock(
    conversationConfig.agent.prompt.prompt || '',
    BASE_PROMPT_START_MARKER,
    BASE_PROMPT_END_MARKER,
    buildLightServiceTrackRoutingBlock()
  );

  // Lazy-load knowledge bases per node ONLY (zero global base KB RAG overhead on 90% Publishing turns!)
  const existingKb: any[] = Array.isArray(conversationConfig.agent?.prompt?.knowledge_base)
    ? conversationConfig.agent.prompt.knowledge_base
    : [];
  const existingProcessKb = existingKb.find(
    (d) => d?.id === PROCESS_KB_DOC.id || d?.name === PROCESS_KB_DOC.name
  );
  const processKbEntry = existingProcessKb
    ? {
        type: existingProcessKb.type || PROCESS_KB_DOC.type,
        name: existingProcessKb.name || PROCESS_KB_DOC.name,
        id: existingProcessKb.id || PROCESS_KB_DOC.id,
        usage_mode: existingProcessKb.usage_mode || PROCESS_KB_DOC.usage_mode,
      }
    : { ...PROCESS_KB_DOC };

  conversationConfig.agent.prompt.knowledge_base = [];

  for (const pubNodeId of [NODE_IDS.trustBuilder, NODE_IDS.howWeWork, NODE_IDS.pubPlan]) {
    if (workflow.nodes[pubNodeId]) {
      const nodeKb: any[] = Array.isArray(workflow.nodes[pubNodeId].additional_knowledge_base)
        ? workflow.nodes[pubNodeId].additional_knowledge_base
        : [];
      const filteredNodeKb = nodeKb.filter(
        (d) => d?.id !== processKbEntry.id && d?.name !== processKbEntry.name
      );
      filteredNodeKb.push(processKbEntry);
      workflow.nodes[pubNodeId].additional_knowledge_base = filteredNodeKb;
    }
  }

  // Add Ghostwriting (2), Audiobook (2), and Marketing (1) override_agent nodes
  workflow.nodes[NODE_IDS.gwProcess] = buildGwProcessNode();
  workflow.nodes[NODE_IDS.gwPlan] = buildGwPlanNode(sendGwToolId);
  workflow.nodes[AB_NODE_IDS.abProcess] = buildAbProcessNode();
  workflow.nodes[AB_NODE_IDS.abPlan] = buildAbPlanNode();
  workflow.nodes[MKT_NODE_IDS.mktPlan] = buildMktPlanNode(mktKbDocId);

  // Augment Publishing Plan Presentation & How we are work nodes idempotently (preserve all original rules)
  if (workflow.nodes[NODE_IDS.pubPlan]) {
    workflow.nodes[NODE_IDS.pubPlan].additional_prompt = upsertMarkedBlock(
      workflow.nodes[NODE_IDS.pubPlan].additional_prompt || '',
      QUESTIONS_GATE_START_MARKER,
      QUESTIONS_GATE_END_MARKER,
      buildPubPreCloseQuestionsBlock()
    );
  }
  if (workflow.nodes[NODE_IDS.howWeWork]) {
    workflow.nodes[NODE_IDS.howWeWork].additional_prompt = upsertMarkedBlock(
      workflow.nodes[NODE_IDS.howWeWork].additional_prompt || '',
      HOW_WE_WORK_GUARD_START_MARKER,
      HOW_WE_WORK_GUARD_END_MARKER,
      buildHowWeWorkToolGuardBlock()
    );
  }
  if (workflow.nodes[NODE_IDS.trustBuilder]) {
    workflow.nodes[NODE_IDS.trustBuilder].additional_prompt = upsertMarkedBlock(
      workflow.nodes[NODE_IDS.trustBuilder].additional_prompt || '',
      HOW_WE_WORK_GUARD_START_MARKER,
      HOW_WE_WORK_GUARD_END_MARKER,
      buildHowWeWorkToolGuardBlock()
    );
  }
  if (workflow.edges['edge_01kz92j9dje2h8a9vgf2rfqyeb']) {
    workflow.edges['edge_01kz92j9dje2h8a9vgf2rfqyeb'].forward_condition.condition =
      'Client looks satisfied, feels interested in publishing, mentions/provides their email address for the publishing roadmap, or asks about publishing plans/process/pricing.';
  }
  if (workflow.edges[EDGE_IDS.howWeWorkToPubPlan]) {
    workflow.edges[EDGE_IDS.howWeWorkToPubPlan].forward_condition.condition =
      'Once the 6-step publishing process has been explained AND the caller expresses satisfaction/readiness to explore options, asks about publishing plans or pricing, OR mentions/provides their email address to receive the publishing roadmap.';
  }
  if (workflow.edges[EDGE_IDS.pubPlanToTransfer]) {
    workflow.edges[EDGE_IDS.pubPlanToTransfer].forward_condition.condition =
      buildStrictTransferEdgeCondition('Publishing');
  }

  // Add new edges
  workflow.edges[EDGE_IDS.introToGwPlan] = makeEdge(
    NODE_IDS.intro,
    NODE_IDS.gwPlan,
    'Ghostwriting Follow-up: Direct to Plan & Pricing',
    'If the user is available to talk AND (service_track is "ghostwriting" OR prior chat/caller shows they need ghostwriting from ideas, memories, notes, few pages, writer\'s block, or partial script) AND (the Ghostwriting Process was already explained in chat OR the user directly asks for ghostwriting pricing, plans, or proposal right away)'
  );
  workflow.edges[EDGE_IDS.introToGwProcess] = makeEdge(
    NODE_IDS.intro,
    NODE_IDS.gwProcess,
    'Ghostwriting Follow-up: To Process & Value',
    'If the user is available to talk AND (service_track is "ghostwriting" OR writing_stage/chat_summary indicates idea-only, memories, handwritten notes, few pages, stuck in writing, or ghostwriting interest) AND the Ghostwriting Process has not yet been fully walked through'
  );
  workflow.edges[EDGE_IDS.qualToGwProcess] = makeEdge(
    NODE_IDS.qualification,
    NODE_IDS.gwProcess,
    'Needs Ghostwriting (Idea / Few Pages / Stuck / Partial Script)',
    'If during qualification the caller reveals they only have an idea, memories, outline, or handwritten notes, have written only a few pages (under 18 pages), are stuck in writing / facing writer\'s block, want our team to complete their partial script, or explicitly express interest in ghostwriting'
  );
  workflow.edges[EDGE_IDS.trustToGwProcess] = makeEdge(
    NODE_IDS.trustBuilder,
    NODE_IDS.gwProcess,
    'Ghostwriting Need Surfaced -> Ghostwriting Process',
    'If the caller is ready to learn how we work AND (service_track is "ghostwriting" OR they need help writing/completing their book from ideas, notes, few pages, or a partial script)'
  );
  workflow.edges[EDGE_IDS.gwProcessToPlan] = makeEdge(
    NODE_IDS.gwProcess,
    NODE_IDS.gwPlan,
    'Ready for Ghostwriting Plan & Pricing',
    'Once the caller understands our Ghostwriting + Publishing process and confirms readiness to explore plan options, OR directly asks about ghostwriting pricing, packages, or receiving the proposal email'
  );
  workflow.edges[EDGE_IDS.gwPlanToTransfer] = makeEdge(
    NODE_IDS.gwPlan,
    NODE_IDS.liveTransfer,
    'Client agrees to Ghostwriting plan, price, or deposit -> Live Transfer',
    buildStrictTransferEdgeCondition('Ghostwriting + Publishing')
  );
  workflow.edges[EDGE_IDS.gwPlanToContract] = makeEdge(
    NODE_IDS.gwPlan,
    NODE_IDS.contractManager,
    'Last Resort ONLY: Client refused pivot & insisted twice on contract',
    "ABSOLUTE LAST RESORT ONLY: Trigger ONLY if ALL THREE conditions are true: (1) the user explicitly demanded a written contract before proceeding, (2) the agent ALREADY reassured them once that 100% ownership/royalties and deliverables are in the written proposal and invited them to transfer to the live onboarding specialist instead, AND (3) AFTER that deflection, the user STILL refuses to transfer and strongly insists a second time on receiving a written contract first."
  );

  // Add 7 Audiobook branch edges
  workflow.edges[AB_EDGE_IDS.introToAbPlan] = makeEdge(
    NODE_IDS.intro,
    AB_NODE_IDS.abPlan,
    'Audiobook Follow-up: Direct to Plan & Bundle Sum',
    'If the user is available to talk AND (service_track is "audiobook" OR prior chat discusses audiobook production / Audible / Human vs AI narration) AND (Audiobook process was already explained in chat OR caller asks directly for audiobook pricing, bundle sum, or total)'
  );
  workflow.edges[AB_EDGE_IDS.introToAbProcess] = makeEdge(
    NODE_IDS.intro,
    AB_NODE_IDS.abProcess,
    'Audiobook Follow-up: To Audiobook Process & Discovery',
    'If the user is available to talk AND (service_track is "audiobook" OR chat mentions needing an audiobook / Audible / ACX / narrator) AND the Audiobook Process or narration preference still needs walkthrough'
  );
  workflow.edges[AB_EDGE_IDS.qualToAbProcess] = makeEdge(
    NODE_IDS.qualification,
    AB_NODE_IDS.abProcess,
    'Needs Audiobook Production (Standalone or Bundled)',
    'If during qualification the caller says they want an audiobook, audio version, Audible/ACX release, or Human/AI narration (alone or alongside Publishing or Ghostwriting)'
  );
  workflow.edges[AB_EDGE_IDS.trustToAbProcess] = makeEdge(
    NODE_IDS.trustBuilder,
    AB_NODE_IDS.abProcess,
    'Audiobook Need Surfaced -> Audiobook Process',
    'If the caller asks about or wants an audiobook (standalone or bundled with publishing/ghostwriting) during trust building'
  );
  workflow.edges[AB_EDGE_IDS.abProcessToPlan] = makeEdge(
    AB_NODE_IDS.abProcess,
    AB_NODE_IDS.abPlan,
    'Ready for Audiobook Plan & Bundle Total',
    'Once the caller understands the Audiobook Process and their length/narration preference is clear, OR they ask directly for audiobook pricing, bundle sum, or overall total'
  );
  workflow.edges[AB_EDGE_IDS.abPlanToTransfer] = makeEdge(
    AB_NODE_IDS.abPlan,
    NODE_IDS.liveTransfer,
    'Client agrees to Audiobook / Bundle total -> Live Transfer',
    buildStrictTransferEdgeCondition('Audiobook / Combined Bundle')
  );
  workflow.edges[AB_EDGE_IDS.abPlanToContract] = makeEdge(
    AB_NODE_IDS.abPlan,
    NODE_IDS.contractManager,
    'Last Resort ONLY: Audiobook client refused pivot & insisted twice on contract',
    "ABSOLUTE LAST RESORT ONLY: Trigger ONLY if ALL THREE conditions are true: (1) the user explicitly demanded a written contract before proceeding, (2) the agent ALREADY reassured them once that deliverables and 100% ownership rights are in writing and invited them to transfer to the live specialist instead, AND (3) AFTER that deflection, the user STILL refuses to transfer and strongly insists a second time on receiving a written contract first."
  );

  // Add 5 Marketing branch edges
  workflow.edges[MKT_EDGE_IDS.introToMkt] = makeEdge(
    NODE_IDS.intro,
    MKT_NODE_IDS.mktPlan,
    'Marketing Follow-up: To Marketing Bundles & Close',
    'If the user is available to talk AND (service_track is "marketing" OR caller asks about book marketing bundles, Starter/Silver/Gold promotion packages, PR, Amazon Bestseller campaign, or expanding already-published book sales)'
  );
  workflow.edges[MKT_EDGE_IDS.qualToMkt] = makeEdge(
    NODE_IDS.qualification,
    MKT_NODE_IDS.mktPlan,
    'Needs Marketing Plans / Bundles (Starter / Silver / Gold)',
    'If during qualification the caller wants book marketing plans, promotion, PR campaigns, Amazon Bestseller campaign, or the Book Publishing + Marketing Starter/Silver/Gold bundle'
  );
  workflow.edges[MKT_EDGE_IDS.trustToMkt] = makeEdge(
    NODE_IDS.trustBuilder,
    MKT_NODE_IDS.mktPlan,
    'Marketing Need Surfaced -> Marketing Plans Node',
    'If the caller asks about book marketing campaigns, Silver/Gold bundles, or promotional services during trust building'
  );
  workflow.edges[MKT_EDGE_IDS.mktToTransfer] = makeEdge(
    MKT_NODE_IDS.mktPlan,
    NODE_IDS.liveTransfer,
    'Client agrees to Marketing Bundle -> Live Transfer',
    buildStrictTransferEdgeCondition('Marketing Bundle')
  );
  workflow.edges[MKT_EDGE_IDS.mktToContract] = makeEdge(
    MKT_NODE_IDS.mktPlan,
    NODE_IDS.contractManager,
    'Last Resort ONLY: Marketing client refused pivot & insisted twice on contract',
    "ABSOLUTE LAST RESORT ONLY: Trigger ONLY if ALL THREE conditions are true: (1) the user explicitly demanded a written contract before proceeding, (2) the agent ALREADY reassured them once that deliverables and 100% ownership/royalties are in writing and invited them to transfer to the live specialist instead, AND (3) AFTER that deflection, the user STILL refuses to transfer and strongly insists a second time on receiving a written contract first."
  );

  // Update edge_order on existing source nodes (audiobook, marketing & ghostwriting edges before generic fallbacks)
  workflow.nodes[NODE_IDS.intro].edge_order = prependEdgeOrder(
    workflow.nodes[NODE_IDS.intro].edge_order,
    [
      AB_EDGE_IDS.introToAbPlan,
      AB_EDGE_IDS.introToAbProcess,
      MKT_EDGE_IDS.introToMkt,
      EDGE_IDS.introToGwPlan,
      EDGE_IDS.introToGwProcess,
    ]
  );
  workflow.nodes[NODE_IDS.qualification].edge_order = prependEdgeOrder(
    workflow.nodes[NODE_IDS.qualification].edge_order,
    [AB_EDGE_IDS.qualToAbProcess, MKT_EDGE_IDS.qualToMkt, EDGE_IDS.qualToGwProcess]
  );
  workflow.nodes[NODE_IDS.trustBuilder].edge_order = prependEdgeOrder(
    workflow.nodes[NODE_IDS.trustBuilder].edge_order,
    [AB_EDGE_IDS.trustToAbProcess, MKT_EDGE_IDS.trustToMkt, EDGE_IDS.trustToGwProcess]
  );

  console.log(
    `3. Patching agent ${AGENT_ID} (${Object.keys(workflow.nodes).length} nodes, ${Object.keys(workflow.edges).length} edges)...`
  );
  const patchRes = await elFetch(apiKey, `/v1/convai/agents/${AGENT_ID}`, {
    method: 'PATCH',
    body: JSON.stringify({
      conversation_config: conversationConfig,
      workflow,
    }),
  });

  if (!patchRes.ok) {
    console.error('PATCH FAILED:', patchRes.status, patchRes.raw);
    process.exit(1);
  }
  console.log(`   PATCH ACCEPTED! HTTP ${patchRes.status}`);

  console.log(`4. Running fresh GET read-back verification on ${AGENT_ID}...`);
  const getAfter = await elFetch(apiKey, `/v1/convai/agents/${AGENT_ID}`);
  if (!getAfter.ok) {
    throw new Error(`Read-back GET failed (${getAfter.status}): ${getAfter.raw}`);
  }

  const verified = getAfter.data;
  const vNodes = verified.workflow?.nodes || {};
  const vEdges = verified.workflow?.edges || {};
  const vPlaceholders =
    verified.conversation_config?.agent?.dynamic_variables?.dynamic_variable_placeholders || {};
  const vPrompt: string = verified.conversation_config?.agent?.prompt?.prompt || '';

  const vKb: any[] = verified.conversation_config?.agent?.prompt?.knowledge_base || [];
  const hasProcessKbOn = (nodeId: string) =>
    ((vNodes[nodeId]?.additional_knowledge_base || []) as any[]).some(
      (d) => d?.id === PROCESS_KB_DOC.id || d?.name === PROCESS_KB_DOC.name
    );

  console.log(
    `   Base prompt chars: ${beforeBasePromptChars} -> ${vPrompt.length} (saved ${beforeBasePromptChars - vPrompt.length} chars) | Base KB count: ${vKb.length}`
  );

  const checks: Array<[string, boolean]> = [
    ['Total nodes === 16', Object.keys(vNodes).length === 16],
    ['Base agent knowledge_base is empty (zero global RAG overhead)', vKb.length === 0],
    [
      'Base prompt is slim (<13,800 chars) without Marketing/Audiobook bloat',
      vPrompt.includes(BASE_PROMPT_START_MARKER) &&
        vPrompt.length < 13800 &&
        !vPrompt.includes('Book Publishing + Marketing Bundle') &&
        !vPrompt.includes('AI Generated Audiobook'),
    ],
    [
      'Process KB lazy-attached ONLY to Trust Builder, How we are work & Pub Plan nodes',
      hasProcessKbOn(NODE_IDS.trustBuilder) &&
        hasProcessKbOn(NODE_IDS.howWeWork) &&
        hasProcessKbOn(NODE_IDS.pubPlan),
    ],
    ['Marketing Plans node exists', Boolean(vNodes[MKT_NODE_IDS.mktPlan])],
    [
      'Marketing KB & send_marketing_plans_all attached ONLY to Marketing node',
      ((vNodes[MKT_NODE_IDS.mktPlan]?.additional_knowledge_base || []) as any[]).some((d) => d?.id === mktKbDocId) &&
        (vNodes[MKT_NODE_IDS.mktPlan]?.additional_tool_ids || []).includes(SEND_MARKETING_TOOL_ID),
    ],
    ['All 5 Marketing edges persisted', Object.values(MKT_EDGE_IDS).every((id) => Boolean(vEdges[id]))],
    [
      'Marketing transfer edge enforces STRICT EXCLUSIONS + questions gate',
      String(vEdges[MKT_EDGE_IDS.mktToTransfer]?.forward_condition?.condition || '').includes('STRICT EXCLUSIONS'),
    ],
    ['Ghostwriting Process node exists', Boolean(vNodes[NODE_IDS.gwProcess])],
    ['Ghostwriting Plan node exists', Boolean(vNodes[NODE_IDS.gwPlan])],
    ['Audiobook Process node exists', Boolean(vNodes[AB_NODE_IDS.abProcess])],
    ['Audiobook Plan node exists', Boolean(vNodes[AB_NODE_IDS.abPlan])],
    [
      'All 7 Audiobook edges persisted',
      Object.values(AB_EDGE_IDS).every((id) => Boolean(vEdges[id])),
    ],
    [
      'Audiobook transfer edge enforces STRICT EXCLUSIONS + questions gate',
      String(vEdges[AB_EDGE_IDS.abPlanToTransfer]?.forward_condition?.condition || '').includes('STRICT EXCLUSIONS'),
    ],
    [
      'send_ghostwriting_plan tool attached to GW Plan node',
      (vNodes[NODE_IDS.gwPlan]?.additional_tool_ids || []).includes(sendGwToolId),
    ],
    [
      'request_manager_discount_approval NOT attached to GW Plan node (employee-coupon flow)',
      !(vNodes[NODE_IDS.gwPlan]?.additional_tool_ids || []).includes(MANAGER_APPROVAL_TOOL_ID),
    ],
    ['All 7 Ghostwriting edges persisted', Object.values(EDGE_IDS).every((id) => Boolean(vEdges[id]))],
    [
      'GW transfer edge enforces STRICT EXCLUSIONS + questions gate',
      String(vEdges[EDGE_IDS.gwPlanToTransfer]?.forward_condition?.condition || '').includes('STRICT EXCLUSIONS'),
    ],
    [
      'Pub transfer edge enforces STRICT EXCLUSIONS + questions gate',
      String(vEdges[EDGE_IDS.pubPlanToTransfer]?.forward_condition?.condition || '').includes('STRICT EXCLUSIONS'),
    ],
    [
      'GW Plan node enforces "do you have any questions" pre-close gate',
      /do you have any questions/i.test(String(vNodes[NODE_IDS.gwPlan]?.additional_prompt || '')),
    ],
    [
      'Pub Plan node enforces "do you have any questions" pre-close gate',
      /do you have any questions/i.test(String(vNodes[NODE_IDS.pubPlan]?.additional_prompt || '')),
    ],
    [
      'How we are work blocks send_email & hands off on email/pricing',
      String(vNodes[NODE_IDS.howWeWork]?.additional_prompt || '').includes('NEVER call `send_email`') &&
        String(vEdges[EDGE_IDS.howWeWorkToPubPlan]?.forward_condition?.condition || '').includes('email address'),
    ],
    ['service_track placeholder persisted', vPlaceholders.service_track === 'publishing'],
    ['Base prompt contains Ghostwriting track rules', vPrompt.includes(BASE_PROMPT_START_MARKER)],
    [
      'All 11 original Publishing nodes preserved',
      [
        'start_node',
        NODE_IDS.intro,
        'node_01kz8mqzzfemkv6xmypm2pe82n',
        NODE_IDS.qualification,
        NODE_IDS.trustBuilder,
        'node_01kz92j9dhegyrpyq47dy7cvxh',
        'node_01kz8nwhkyeqkb3qvqj5q1r6vr',
        NODE_IDS.contractManager,
        NODE_IDS.liveTransfer,
        'node_01kz8pyj1aeketq6755wwq2zkq',
        'node_01kz8qs09ge8na1wnsfd8rh5k5',
      ].every((id) => Boolean(vNodes[id])),
    ],
  ];

  let allOk = true;
  for (const [label, passed] of checks) {
    console.log(`   [${passed ? 'PASS' : 'FAIL'}] ${label}`);
    if (!passed) allOk = false;
  }

  console.log(`   Version ID: ${verified.version_id || 'n/a'}`);
  console.log(`   Tool ID (send_ghostwriting_plan): ${sendGwToolId}`);
  if (!allOk) {
    process.exit(1);
  }
  console.log('SUCCESS: ElevenLabs agent accepted and verified 100%!');
}

main().catch((err) => {
  console.error('SYNC ERROR:', err);
  process.exit(1);
});
