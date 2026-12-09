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
  STAGE_INITIAL_ENGAGEMENT_PROMPT_SMM,
  STAGE_QUALIFYING_PROMPT_SMM,
  STAGE_VALUE_CREATION_PROMPT_SMM,
  STAGE_CONTACT_CAPTURE_PROMPT_SMM,
  STAGE_PLANS_PROMPT_SMM,
  STAGE_SCHEDULING_PROMPT_SMM,
} from './prompt';
import { CHAT_TO_CALL_TOOLS } from './tools';
import { activeChatSessionStore } from './contextStore';

function getChannelStagePrompt(
  stage: 'INITIAL_ENGAGEMENT' | 'QUALIFYING' | 'VALUE_CREATION' | 'CONTACT_CAPTURE' | 'PLANS' | 'SCHEDULING'
): string {
  const store = activeChatSessionStore.getStore();
  const isSMM = store?.channel === 'smm' || store?.platform === 'messenger' || store?.chatType === 'SMM';

  if (isSMM) {
    switch (stage) {
      case 'INITIAL_ENGAGEMENT':
        return STAGE_INITIAL_ENGAGEMENT_PROMPT_SMM;
      case 'QUALIFYING':
        return STAGE_QUALIFYING_PROMPT_SMM;
      case 'VALUE_CREATION':
        return STAGE_VALUE_CREATION_PROMPT_SMM;
      case 'CONTACT_CAPTURE':
        return STAGE_CONTACT_CAPTURE_PROMPT_SMM;
      case 'PLANS':
        return STAGE_PLANS_PROMPT_SMM;
      case 'SCHEDULING':
        return STAGE_SCHEDULING_PROMPT_SMM;
    }
  }

  // Default: Live Chat (Website / PPC)
  switch (stage) {
    case 'INITIAL_ENGAGEMENT':
      return STAGE_INITIAL_ENGAGEMENT_PROMPT_LIVE;
    case 'QUALIFYING':
      return STAGE_QUALIFYING_PROMPT_LIVE;
    case 'VALUE_CREATION':
      return STAGE_VALUE_CREATION_PROMPT_LIVE;
    case 'CONTACT_CAPTURE':
      return STAGE_CONTACT_CAPTURE_PROMPT_LIVE;
    case 'PLANS':
      return STAGE_PLANS_PROMPT_LIVE;
    case 'SCHEDULING':
      return STAGE_SCHEDULING_PROMPT_LIVE;
  }
}

// Define Custom State
export const ChatToCallAgentState = Annotation.Root({
  ...MessagesAnnotation.spec,
  conversationStage: Annotation<string>({
    reducer: (x, y) => y ?? x,
    default: () => 'INITIAL_ENGAGEMENT',
  }),
});

export function createChatToCallModel(modelName = DEFAULT_GEMINI_MODEL) {
  return createGeminiModel({ model: modelName, temperature: 0.1 }).bindTools(CHAT_TO_CALL_TOOLS);
}

// 1. Stage Evaluator Router Node (Pure Semantic LLM - Zero Regexes)
async function evaluateStageTransition(state: typeof ChatToCallAgentState.State) {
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
    detectedIntent: z.enum([
      'GENERAL_INQUIRY_OR_GREETING',
      'USER_OPTOUT_OR_STOP',
      'ACCIDENTAL_CLICK_OR_DECLINE',
      'BOOK_QUALIFYING_INFO',
      'PROCESS_OR_DISTRIBUTION_DISCUSSION',
      'AGREED_TO_IMMEDIATE_CALL',
      'AGREED_TO_WORLDWIDE_DISTRIBUTION_SCHEDULE',
      'REQUESTED_FUTURE_OR_DELAYED_CALL',
      'DECLINED_CALL_PREFERS_CHAT',
      'SELECTED_PLAN',
      'PROVIDING_CONTACT_INFO',
      'CALL_CONNECTION_ISSUE_OR_RETRY',
      'POST_SCHEDULING_ACKNOWLEDGMENT_OR_UPDATE',
    ]),
    reasoning: z.string().describe('Explanation for why this stage was chosen based on the conversation context.'),
  });

  const evaluatorModel = createGeminiModel({ temperature: 0.1 }).withStructuredOutput(transitionSchema);

  const prompt = `You are a conversation router for an instant Chat-to-Call publishing consultant chatbot (Emma).
Current Stage: ${currentStage}

Core Funnel Stages:
1. INITIAL_ENGAGEMENT: Welcome, initial greetings, and broad publishing questions.
2. QUALIFYING: Discovering manuscript readiness, genre, and approximate word/page count.
3. VALUE_CREATION: Explaining publishing process, Amazon vs worldwide bookstore distribution, and offering consultative calls.
4. CONTACT_CAPTURE: Collecting phone number and email for an IMMEDIATE direct call, and confirming right-now calling.
5. PLANS: Sequential presentation of publishing packages in chat when author declines a voice call.
6. SCHEDULING: Scheduling a consultation call for a future date/time, delay (e.g. in 5-10 minutes), OR scheduling with the Global Distribution Consultant. Also handles post-scheduling acknowledgments and phone number corrections.

State Transition Rules:
- USER OPTOUT / STOP / UNSUBSCRIBE:
  If the user messages "STOP", "unsubscribe", "stop messaging", "cancel", "leave me alone", or expresses wanting to stop receiving messages:
  Intent: USER_OPTOUT_OR_STOP. Route to INITIAL_ENGAGEMENT so Emma sends the canonical unsubscribe confirmation and unhooks.

- ACCIDENTAL CLICK / MISTAKE / NOT INTERESTED:
  If the user states they typed by accident, clicked by mistake, or do not have a book, route to INITIAL_ENGAGEMENT so Emma can provide a graceful, polite exit without sales pressure.

- POST-SCHEDULING ACKNOWLEDGMENT OR NUMBER UPDATE:
  If a call was ALREADY scheduled/confirmed earlier in the chat, and the user sends an acknowledgment ("good", "thanks", "ok", "sounds good", "see you"), or sends an updated phone number / rescheduled time, STAY in SCHEDULING so Emma can confirm the update or close warmly without re-pitching.

- SPECIAL RULE FOR WORLDWIDE BOOKSTORE DISTRIBUTION:
  If the conversation is about Worldwide Bookstore Distribution (the 200-500 global bookstore network) and the author agrees to a consultation or call with the Global Distribution Consultant:
  Transition directly to SCHEDULING! (Worldwide distribution requires scheduling with a specialist; NEVER trigger immediate live outbound dial).

- IMMEDIATE CALL AGREEMENT:
  If the assistant offered a quick call right now to discuss publishing options/goals, and the user agrees (e.g. "yes", "sure", "ok", "call me"):
  Transition to CONTACT_CAPTURE.

- DELAY OR SPECIFIC TIME REQUESTED:
  If the user asks for a delay (e.g. "after 5 minutes", "in 10 minutes", "not right now") or provides a scheduled date/time (e.g. "tomorrow at 2 PM"):
  Transition to SCHEDULING.

- CONTACT CAPTURE IN PROGRESS:
  If in CONTACT_CAPTURE and the author provides their phone or email, stay in CONTACT_CAPTURE so lead info is saved.
  If the assistant asks "Can I call you right now?" and the author agrees ("yes", "sure", "now"), STAY in CONTACT_CAPTURE so the call can trigger!

- DECLINING CALL / PREFERRING CHAT:
  If the assistant offered a call and the author explicitly prefers to chat (e.g. "no", "just tell me here", "rather chat", "share here"):
  Transition to PLANS.

- PLAN SELECTION IN CHAT:
  If in PLANS and the author chooses or likes a plan (e.g. "Nationwide looks good", "I'll take Kickstarter", "Global plan"):
  Transition to SCHEDULING.

- BOOK DETAILS & PROGRESSION:
  From INITIAL_ENGAGEMENT -> Move to QUALIFYING when user mentions their book, story idea, or starts answering questions.
  From QUALIFYING -> Stay in QUALIFYING while finding out manuscript status AND word/page count. Move to VALUE_CREATION once book status and size are known.
  From VALUE_CREATION -> Stay in VALUE_CREATION while discussing process or distribution goals until a call is accepted or declined.

Evaluate the entire conversation context and determine the next stage.`;

  try {
    const response = await evaluatorModel.invoke([
      new SystemMessage(prompt),
      ...state.messages,
    ]);
    console.log(
      `[Chat-to-Call Evaluator] Intent: ${response.detectedIntent} | Reason: ${response.reasoning} | Old: ${currentStage} -> New: ${response.nextStage}`
    );
    return { conversationStage: response.nextStage };
  } catch (error) {
    console.error('[Chat-to-Call Evaluator] Error:', error);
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

// 2. Stage Execution Nodes
async function runInitialEngagementNode(state: typeof ChatToCallAgentState.State) {
  const model = createChatToCallModel();
  const response = await model.invoke([
    buildStageSystemMessage(getChannelStagePrompt('INITIAL_ENGAGEMENT'), state.messages),
    ...state.messages,
  ]);
  return { messages: [response] };
}

async function runQualifyingNode(state: typeof ChatToCallAgentState.State) {
  const model = createChatToCallModel();
  const response = await model.invoke([
    buildStageSystemMessage(getChannelStagePrompt('QUALIFYING'), state.messages),
    ...state.messages,
  ]);
  return { messages: [response] };
}

async function runValueCreationNode(state: typeof ChatToCallAgentState.State) {
  const model = createChatToCallModel();
  const response = await model.invoke([
    buildStageSystemMessage(getChannelStagePrompt('VALUE_CREATION'), state.messages),
    ...state.messages,
  ]);
  return { messages: [response] };
}

async function runContactNode(state: typeof ChatToCallAgentState.State) {
  const model = createChatToCallModel();
  const response = await model.invoke([
    buildStageSystemMessage(getChannelStagePrompt('CONTACT_CAPTURE'), state.messages),
    ...state.messages,
  ]);
  return { messages: [response] };
}

async function runPlansNode(state: typeof ChatToCallAgentState.State) {
  const model = createChatToCallModel();
  const response = await model.invoke([
    buildStageSystemMessage(getChannelStagePrompt('PLANS'), state.messages),
    ...state.messages,
  ]);
  return { messages: [response] };
}

async function runSchedulingNode(state: typeof ChatToCallAgentState.State) {
  const model = createChatToCallModel();
  const response = await model.invoke([
    buildStageSystemMessage(getChannelStagePrompt('SCHEDULING'), state.messages),
    ...state.messages,
  ]);
  return { messages: [response] };
}

const toolNode = new ToolNode(CHAT_TO_CALL_TOOLS);

function routeToStage(state: typeof ChatToCallAgentState.State) {
  return state.conversationStage || 'INITIAL_ENGAGEMENT';
}

function shouldContinueFromStage(state: typeof ChatToCallAgentState.State) {
  const lastMessage = state.messages[state.messages.length - 1];
  if (
    lastMessage &&
    'tool_calls' in lastMessage &&
    Array.isArray((lastMessage as AIMessage).tool_calls) &&
    (lastMessage as AIMessage).tool_calls!.length > 0
  ) {
    return 'tools';
  }
  return END;
}

const workflow = new StateGraph(ChatToCallAgentState)
  .addNode('evaluator', evaluateStageTransition)
  .addNode('INITIAL_ENGAGEMENT', runInitialEngagementNode)
  .addNode('QUALIFYING', runQualifyingNode)
  .addNode('VALUE_CREATION', runValueCreationNode)
  .addNode('CONTACT_CAPTURE', runContactNode)
  .addNode('PLANS', runPlansNode)
  .addNode('SCHEDULING', runSchedulingNode)
  .addNode('tools', toolNode)

  .addEdge(START, 'evaluator')

  .addConditionalEdges('evaluator', routeToStage, {
    INITIAL_ENGAGEMENT: 'INITIAL_ENGAGEMENT',
    QUALIFYING: 'QUALIFYING',
    VALUE_CREATION: 'VALUE_CREATION',
    CONTACT_CAPTURE: 'CONTACT_CAPTURE',
    PLANS: 'PLANS',
    SCHEDULING: 'SCHEDULING',
  })

  .addConditionalEdges('INITIAL_ENGAGEMENT', shouldContinueFromStage, {
    tools: 'tools',
    [END]: END,
  })
  .addConditionalEdges('QUALIFYING', shouldContinueFromStage, {
    tools: 'tools',
    [END]: END,
  })
  .addConditionalEdges('VALUE_CREATION', shouldContinueFromStage, {
    tools: 'tools',
    [END]: END,
  })
  .addConditionalEdges('CONTACT_CAPTURE', shouldContinueFromStage, {
    tools: 'tools',
    [END]: END,
  })
  .addConditionalEdges('PLANS', shouldContinueFromStage, {
    tools: 'tools',
    [END]: END,
  })
  .addConditionalEdges('SCHEDULING', shouldContinueFromStage, {
    tools: 'tools',
    [END]: END,
  })

  .addConditionalEdges('tools', routeToStage, {
    INITIAL_ENGAGEMENT: 'INITIAL_ENGAGEMENT',
    QUALIFYING: 'QUALIFYING',
    VALUE_CREATION: 'VALUE_CREATION',
    CONTACT_CAPTURE: 'CONTACT_CAPTURE',
    PLANS: 'PLANS',
    SCHEDULING: 'SCHEDULING',
  });

export const chatToCallGraph = workflow.compile();
export const smmChatGraph = chatToCallGraph;
