import { z } from 'zod';
import { createGeminiModel, DEFAULT_GEMINI_MODEL } from '@/lib/ai/gemini';
import { StateGraph, START, END, Annotation } from '@langchain/langgraph';
import { MessagesAnnotation } from '@langchain/langgraph';
import { SystemMessage, AIMessage, BaseMessage } from '@langchain/core/messages';
import { ToolNode } from '@langchain/langgraph/prebuilt';

import {
  STAGE_INITIAL_ENGAGEMENT_PROMPT,
  STAGE_QUALIFYING_PROMPT,
  STAGE_VALUE_CREATION_PROMPT,
  STAGE_CONTACT_CAPTURE_PROMPT,
  STAGE_PLANS_PROMPT,
  STAGE_SCHEDULING_PROMPT
} from './prompt';
import { AGENT_TOOLS } from './tools';

// Define Custom State
export const AgentState = Annotation.Root({
  ...MessagesAnnotation.spec,
  conversationStage: Annotation<string>({
    reducer: (x, y) => y ?? x,
    default: () => "INITIAL_ENGAGEMENT"
  }),
});

export function createAlexChatModel(modelName = DEFAULT_GEMINI_MODEL) {
  return createGeminiModel({ model: modelName, temperature: 0.1 }).bindTools(AGENT_TOOLS);
}

// ============================================================================
// 1. STAGE EVALUATOR NODE (The Router Logic)
// ============================================================================
async function evaluateStageTransition(state: typeof AgentState.State) {
  const lastMessage = state.messages[state.messages.length - 1];

  if (!lastMessage || lastMessage._getType() !== 'human') {
    return {};
  }

  const currentStage = state.conversationStage || 'INITIAL_ENGAGEMENT';

  const transitionSchema = z.object({
    nextStage: z.enum(["INITIAL_ENGAGEMENT", "QUALIFYING", "VALUE_CREATION", "CONTACT_CAPTURE", "PLANS", "SCHEDULING"]),
    reasoning: z.string().describe("Explanation for why this stage was chosen based on the rules.")
  });

  const evaluatorModel = createGeminiModel({ temperature: 0 }).withStructuredOutput(transitionSchema);

  const prompt = `You are a conversation router for a publishing consultant chatbot.
Current Stage: ${currentStage}

Rules for transitioning:
- If Current Stage is INITIAL_ENGAGEMENT: Move to QUALIFYING if the user shares details about a book, intent to publish, or answers questions about their book. Otherwise, stay in INITIAL_ENGAGEMENT.
- If Current Stage is QUALIFYING: If the user explicitly refuses a call (e.g., "no", "not interested in a call"), move to PLANS. Otherwise, move to VALUE_CREATION if the user provides sufficient details about their book (e.g. pages, length, goals). If they haven't provided details or just say "yes" without details, stay in QUALIFYING.
- If Current Stage is VALUE_CREATION: Move to CONTACT_CAPTURE if the user shows interest in hearing about the plans, scheduling, or if all their questions are answered and they are ready to move forward. Otherwise stay in VALUE_CREATION to continue providing value and answering questions.
- If Current Stage is CONTACT_CAPTURE: STAY IN CONTACT_CAPTURE while contact info is being requested, provided, or validated. When the user sends their contact details, STAY in CONTACT_CAPTURE so the agent can validate them using tools. ONLY move to PLANS if the contact information has already been successfully verified and accepted by the agent, OR if the user explicitly refuses to provide it (e.g., "no", "not comfortable", "just tell me here").
- If Current Stage is PLANS: Move to SCHEDULING if they say "yes" to scheduling a call, explicitly pick a plan, or are ready to move forward. If they refuse the call, prefer to see plans in chat, or are asking questions, stay in PLANS.
- General Rule: DO NOT move to SCHEDULING unless the author is completely satisfied, all questions have been answered, and they are explicitly ready to move forward to a call.
- If Current Stage is SCHEDULING: Stay in SCHEDULING.

Evaluate the conversation history and determine the next stage.`;

  try {
    const response = await evaluatorModel.invoke([
      new SystemMessage(prompt),
      ...state.messages,
    ]);

    console.log(`[Stage Evaluator LLM] Reason: ${response.reasoning} | Old Stage: ${currentStage} | New Stage: ${response.nextStage}`);
    return { conversationStage: response.nextStage };
  } catch (error) {
    console.error("[Stage Evaluator LLM] Error:", error);
    return { conversationStage: currentStage };
  }
}

export function detectPhoneNumberFromMessages(messages: BaseMessage[]): string | null {
  for (let i = messages.length - 1; i >= 0; i--) {
    const msg = messages[i];
    if (msg._getType() === 'human') {
      const text =
        typeof msg.content === 'string'
          ? msg.content
          : Array.isArray(msg.content)
          ? msg.content
              .filter((c: any) => c.type === 'text' && c.text)
              .map((c: any) => c.text)
              .join(' ')
          : '';
      const digitsOnly = text.replace(/\D/g, '');
      if (digitsOnly.length >= 10 && digitsOnly.length <= 15) {
        return digitsOnly;
      }
    }
    if (msg._getType() === 'ai' && 'tool_calls' in msg && Array.isArray((msg as AIMessage).tool_calls)) {
      for (const tc of (msg as AIMessage).tool_calls || []) {
        if (tc.args && typeof tc.args === 'object' && (tc.args as any).phoneNumber) {
          const digits = String((tc.args as any).phoneNumber).replace(/\D/g, '');
          if (digits.length >= 10 && digits.length <= 15) {
            return digits;
          }
        }
      }
    }
  }
  return null;
}

function buildStageSystemMessage(stagePrompt: string, messages: BaseMessage[]): SystemMessage {
  const detectedPhone = detectPhoneNumberFromMessages(messages);
  let groundTruthInstruction: string;

  if (detectedPhone) {
    groundTruthInstruction = `\n\n# VERIFIED SYSTEM GROUND TRUTH (REAL-TIME CONTEXT):
[CLIENT PHONE NUMBER STATUS: ON FILE (${detectedPhone})]
The client HAS provided a valid phone number in this chat. You may reference their saved details when following up or confirming appointments.`;
  } else {
    groundTruthInstruction = `\n\n# CRITICAL VERIFIED SYSTEM GROUND TRUTH (DO NOT HALLUCINATE):
[CLIENT PHONE NUMBER STATUS: NONE - NO PHONE NUMBER HAS BEEN PROVIDED]
The client has NEVER provided a phone number in this chat.
STRICT MANDATORY RULES:
1. NEVER say "we already have your number on file", "we have your number", or "sounds like a great plan! We already have your number on file".
2. You DO NOT have the client's phone number or contact info from their profile or chat.
3. If the user says they don't have a book, are swamped, or not interested, politely wish them well:
   "No problem at all! Feel free to reach back out to us whenever you are ready. Wishing you all the best!"
4. If the user is interested in a book but busy / leaving, ask for their number ("Could you share your phone number so we can stay in touch?"), NEVER claim you already have it!`;
  }

  return new SystemMessage(stagePrompt + groundTruthInstruction);
}

// ============================================================================
// 2. AGENT STAGE NODES
// ============================================================================
async function runInitialEngagementNode(state: typeof AgentState.State) {
  const model = createAlexChatModel();
  const response = await model.invoke([
    buildStageSystemMessage(STAGE_INITIAL_ENGAGEMENT_PROMPT, state.messages),
    ...state.messages,
  ]);
  return { messages: [response] };
}

async function runQualifyingNode(state: typeof AgentState.State) {
  const model = createAlexChatModel();
  const response = await model.invoke([
    buildStageSystemMessage(STAGE_QUALIFYING_PROMPT, state.messages),
    ...state.messages,
  ]);
  return { messages: [response] };
}

async function runValueCreationNode(state: typeof AgentState.State) {
  const model = createAlexChatModel();
  const response = await model.invoke([
    buildStageSystemMessage(STAGE_VALUE_CREATION_PROMPT, state.messages),
    ...state.messages,
  ]);
  return { messages: [response] };
}

async function runContactNode(state: typeof AgentState.State) {
  const model = createAlexChatModel();
  const response = await model.invoke([
    buildStageSystemMessage(STAGE_CONTACT_CAPTURE_PROMPT, state.messages),
    ...state.messages,
  ]);
  return { messages: [response] };
}

async function runPlansNode(state: typeof AgentState.State) {
  const model = createAlexChatModel();
  const response = await model.invoke([
    buildStageSystemMessage(STAGE_PLANS_PROMPT, state.messages),
    ...state.messages,
  ]);
  return { messages: [response] };
}

async function runSchedulingNode(state: typeof AgentState.State) {
  const model = createAlexChatModel();
  const response = await model.invoke([
    buildStageSystemMessage(STAGE_SCHEDULING_PROMPT, state.messages),
    ...state.messages,
  ]);
  return { messages: [response] };
}

const toolNode = new ToolNode(AGENT_TOOLS);

// ============================================================================
// 3. GRAPH ROUTING & COMPILATION
// ============================================================================

function routeToStage(state: typeof AgentState.State) {
  return state.conversationStage || 'INITIAL_ENGAGEMENT';
}

function shouldContinueFromStage(state: typeof AgentState.State) {
  const lastMessage = state.messages[state.messages.length - 1];
  if (lastMessage && 'tool_calls' in lastMessage && Array.isArray((lastMessage as AIMessage).tool_calls) && (lastMessage as AIMessage).tool_calls!.length > 0) {
    return 'tools';
  }
  return END;
}

const workflow = new StateGraph(AgentState)
  // Add Nodes
  .addNode('evaluator', evaluateStageTransition)
  .addNode('INITIAL_ENGAGEMENT', runInitialEngagementNode)
  .addNode('QUALIFYING', runQualifyingNode)
  .addNode('VALUE_CREATION', runValueCreationNode)
  .addNode('CONTACT_CAPTURE', runContactNode)
  .addNode('PLANS', runPlansNode)
  .addNode('SCHEDULING', runSchedulingNode)
  .addNode('tools', toolNode)

  // Start by evaluating the state
  .addEdge(START, 'evaluator')

  // Then route to the correct stage node
  .addConditionalEdges('evaluator', routeToStage, {
    'INITIAL_ENGAGEMENT': 'INITIAL_ENGAGEMENT',
    'QUALIFYING': 'QUALIFYING',
    'VALUE_CREATION': 'VALUE_CREATION',
    'CONTACT_CAPTURE': 'CONTACT_CAPTURE',
    'PLANS': 'PLANS',
    'SCHEDULING': 'SCHEDULING'
  })

  // From each stage, either end or go to tools
  .addConditionalEdges('INITIAL_ENGAGEMENT', shouldContinueFromStage, {
    'tools': 'tools',
    [END]: END
  })
  .addConditionalEdges('QUALIFYING', shouldContinueFromStage, {
    'tools': 'tools',
    [END]: END
  })
  .addConditionalEdges('VALUE_CREATION', shouldContinueFromStage, {
    'tools': 'tools',
    [END]: END
  })
  .addConditionalEdges('CONTACT_CAPTURE', shouldContinueFromStage, {
    'tools': 'tools',
    [END]: END
  })
  .addConditionalEdges('PLANS', shouldContinueFromStage, {
    'tools': 'tools',
    [END]: END
  })
  .addConditionalEdges('SCHEDULING', shouldContinueFromStage, {
    'tools': 'tools',
    [END]: END
  })

  // If tools ran, we need to go back to the current stage node to process tool output
  .addConditionalEdges('tools', routeToStage, {
    'INITIAL_ENGAGEMENT': 'INITIAL_ENGAGEMENT',
    'QUALIFYING': 'QUALIFYING',
    'VALUE_CREATION': 'VALUE_CREATION',
    'CONTACT_CAPTURE': 'CONTACT_CAPTURE',
    'PLANS': 'PLANS',
    'SCHEDULING': 'SCHEDULING'
  });

export const alexChatGraph = workflow.compile();
