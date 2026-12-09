import { z } from 'zod';
import { createGeminiModel, DEFAULT_GEMINI_MODEL } from '@/lib/ai/gemini';
import { StateGraph, START, END, Annotation } from '@langchain/langgraph';
import { MessagesAnnotation } from '@langchain/langgraph';
import { SystemMessage, AIMessage, BaseMessage } from '@langchain/core/messages';
import { ToolNode } from '@langchain/langgraph/prebuilt';

import {
  STAGE_INITIAL_ENGAGEMENT_PROMPT_LIVE,
  STAGE_QUALIFYING_PROMPT_LIVE,
  STAGE_VALUE_CREATION_PROMPT_LIVE,
  STAGE_CONTACT_CAPTURE_PROMPT_LIVE,
  STAGE_PLANS_PROMPT_LIVE,
  STAGE_SCHEDULING_PROMPT_LIVE,
} from './prompts';
import { LIVE_CHAT_TOOLS } from './tools';

// Define Custom State for Live Chat
export const LiveChatAgentState = Annotation.Root({
  ...MessagesAnnotation.spec,
  conversationStage: Annotation<string>({
    reducer: (x, y) => y ?? x,
    default: () => 'INITIAL_ENGAGEMENT',
  }),
});

export function createLiveChatModel(modelName = DEFAULT_GEMINI_MODEL) {
  return createGeminiModel({ model: modelName, temperature: 0.1 }).bindTools(LIVE_CHAT_TOOLS);
}

// ============================================================================
// 1. STAGE EVALUATOR NODE (Live Chat Router)
// ============================================================================
async function evaluateLiveStageTransition(state: typeof LiveChatAgentState.State) {
  const lastMessage = state.messages[state.messages.length - 1];

  if (!lastMessage || lastMessage._getType() !== 'human') {
    return {};
  }

  const currentStage = state.conversationStage || 'INITIAL_ENGAGEMENT';

  const transitionSchema = z.object({
    nextStage: z.enum([
      'INITIAL_ENGAGEMENT',
      'QUALIFYING',
      'VALUE_CREATION',
      'CONTACT_CAPTURE',
      'PLANS',
      'SCHEDULING',
    ]),
    reasoning: z.string().describe('Explanation for why this stage was chosen based on the rules.'),
  });

  const evaluatorModel = createGeminiModel({ temperature: 0 }).withStructuredOutput(transitionSchema);

  const prompt = `You are a conversation router for a website live chat publishing consultant (Marketing And Publishing House LLC).
Evaluate the current conversation and the latest author message to determine the appropriate next stage.

Current Stage: ${currentStage}

Stage Guidelines:
- INITIAL_ENGAGEMENT: Welcome greeting, initial questions about publishing or book idea, general inquiries.
- QUALIFYING: Author is describing their book, manuscript completion stage, genre, word count, or timeline.
- VALUE_CREATION: Explaining publishing services, royalties (100%), formatting, distribution scope, cover design.
- CONTACT_CAPTURE: Author agrees to a call, asks for a call, provides their phone number/email, or is ready for consultation.
- PLANS: Author asks to see specific packages ($699 Kickstarter, $999 Nationwide, $1,799 Global) in chat.
- SCHEDULING: Author asks to schedule a call for a specific future day/time (e.g., "tomorrow at 3 PM").

Rule: Advance forward naturally based on the author's intent. Never regress backward unless the author explicitly asks a basic initial question.`;

  try {
    const history = state.messages.slice(-6);
    const result = await evaluatorModel.invoke([
      new SystemMessage(prompt),
      ...history,
    ]);

    return { conversationStage: result.nextStage };
  } catch (error) {
    console.warn('⚠️ [Live Chat Router] Stage transition fallback to current stage:', error);
    return { conversationStage: currentStage };
  }
}

// ============================================================================
// 2. STAGE EXECUTION NODES (Live Chat Stages)
// ============================================================================
async function runInitialEngagementStage(state: typeof LiveChatAgentState.State) {
  const model = createLiveChatModel();
  const systemPrompt = new SystemMessage(STAGE_INITIAL_ENGAGEMENT_PROMPT_LIVE);
  const response = await model.invoke([systemPrompt, ...state.messages]);
  return { messages: [response] };
}

async function runQualifyingStage(state: typeof LiveChatAgentState.State) {
  const model = createLiveChatModel();
  const systemPrompt = new SystemMessage(STAGE_QUALIFYING_PROMPT_LIVE);
  const response = await model.invoke([systemPrompt, ...state.messages]);
  return { messages: [response] };
}

async function runValueCreationStage(state: typeof LiveChatAgentState.State) {
  const model = createLiveChatModel();
  const systemPrompt = new SystemMessage(STAGE_VALUE_CREATION_PROMPT_LIVE);
  const response = await model.invoke([systemPrompt, ...state.messages]);
  return { messages: [response] };
}

async function runContactCaptureStage(state: typeof LiveChatAgentState.State) {
  const model = createLiveChatModel();
  const systemPrompt = new SystemMessage(STAGE_CONTACT_CAPTURE_PROMPT_LIVE);
  const response = await model.invoke([systemPrompt, ...state.messages]);
  return { messages: [response] };
}

async function runPlansStage(state: typeof LiveChatAgentState.State) {
  const model = createLiveChatModel();
  const systemPrompt = new SystemMessage(STAGE_PLANS_PROMPT_LIVE);
  const response = await model.invoke([systemPrompt, ...state.messages]);
  return { messages: [response] };
}

async function runSchedulingStage(state: typeof LiveChatAgentState.State) {
  const model = createLiveChatModel();
  const systemPrompt = new SystemMessage(STAGE_SCHEDULING_PROMPT_LIVE);
  const response = await model.invoke([systemPrompt, ...state.messages]);
  return { messages: [response] };
}

// ============================================================================
// 3. CONDITIONAL ROUTERS
// ============================================================================
function routeToCurrentStage(state: typeof LiveChatAgentState.State) {
  const stage = state.conversationStage || 'INITIAL_ENGAGEMENT';
  switch (stage) {
    case 'QUALIFYING':
      return 'qualifying';
    case 'VALUE_CREATION':
      return 'value_creation';
    case 'CONTACT_CAPTURE':
      return 'contact_capture';
    case 'PLANS':
      return 'plans';
    case 'SCHEDULING':
      return 'scheduling';
    case 'INITIAL_ENGAGEMENT':
    default:
      return 'initial_engagement';
  }
}

function shouldContinueToTools(state: typeof LiveChatAgentState.State) {
  const lastMessage = state.messages[state.messages.length - 1];
  if (lastMessage && 'tool_calls' in lastMessage && Array.isArray(lastMessage.tool_calls) && lastMessage.tool_calls.length > 0) {
    return 'tools';
  }
  return END;
}

// ============================================================================
// 4. GRAPH ASSEMBLY & COMPILATION
// ============================================================================
const workflow = new StateGraph(LiveChatAgentState)
  .addNode('stage_evaluator', evaluateLiveStageTransition)
  .addNode('initial_engagement', runInitialEngagementStage)
  .addNode('qualifying', runQualifyingStage)
  .addNode('value_creation', runValueCreationStage)
  .addNode('contact_capture', runContactCaptureStage)
  .addNode('plans', runPlansStage)
  .addNode('scheduling', runSchedulingStage)
  .addNode('tools', new ToolNode(LIVE_CHAT_TOOLS));

workflow.addEdge(START, 'stage_evaluator');

workflow.addConditionalEdges('stage_evaluator', routeToCurrentStage, [
  'initial_engagement',
  'qualifying',
  'value_creation',
  'contact_capture',
  'plans',
  'scheduling',
]);

const stageNodes = [
  'initial_engagement',
  'qualifying',
  'value_creation',
  'contact_capture',
  'plans',
  'scheduling',
] as const;

stageNodes.forEach((node) => {
  workflow.addConditionalEdges(node, shouldContinueToTools, ['tools', END]);
});

workflow.addEdge('tools', END);

export const liveChatGraph = workflow.compile();
