import { MARKETING_BASE_BLOCK, buildMarketingNodeBody } from './lib/marketingCatalogBlocks';

export const MKT_NODE_IDS = {
  mktPlan: 'node_mkt_plan_presentation',
} as const;

export const MKT_EDGE_IDS = {
  introToMkt: 'edge_mkt_intro_to_plan',
  qualToMkt: 'edge_mkt_qual_to_plan',
  trustToMkt: 'edge_mkt_trust_to_plan',
  mktToTransfer: 'edge_mkt_plan_to_transfer',
  mktToContract: 'edge_mkt_plan_to_contract',
} as const;

export const MARKETING_KB_DOC_NAME = 'MPH Marketing Plans & Bundles Knowledge Base';
export const SEND_MARKETING_TOOL_ID = 'tool_8601m0wn1wwdf7kvmpdwe90eyqs1';

export function buildMarketingBasePromptSnippet(): string {
  return `  - ${MARKETING_BASE_BLOCK().body}`;
}

export function buildMktPlanNode(kbDocId: string) {
  const prompt = buildMarketingNodeBody(MARKETING_KB_DOC_NAME);

  return {
    type: 'override_agent',
    position: { x: 580, y: -760 },
    edge_order: [MKT_EDGE_IDS.mktToTransfer, MKT_EDGE_IDS.mktToContract],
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
    additional_knowledge_base: [
      {
        type: 'text',
        name: MARKETING_KB_DOC_NAME,
        id: kbDocId,
        usage_mode: 'auto',
      },
    ],
    additional_tool_ids: [SEND_MARKETING_TOOL_ID],
    label: 'Marketing Plans, Bundle & Close',
    entry_behavior: 'auto',
    forced_tool_name: null,
    allow_interruptions_on_entry: false,
  };
}
