import { END } from '@langchain/langgraph';
import { SystemMessage, type BaseMessage } from '@langchain/core/messages';
import {
  STAGE_DISCOVERY_PACING_PROMPT,
  STAGE_GHOSTWRITING_PROMPT,
  STAGE_AUDIOBOOK_PROMPT,
  STAGE_MARKETING_PROMPT,
  STAGE_CHILDREN_BOOK_PROMPT,
  STAGE_CONTACT_CAPTURE_PROMPT,
  STAGE_CALL_SCHEDULING_PROMPT,
  STAGE_CONTACT_CAPTURE_LEAD_ONLY_PROMPT,
  buildPackagePitchPrompt,
  buildObjectionHandlingPrompt,
  assembleStagePrompt,
  buildFinalModeOverride,
  type StagePromptContext,
} from '../prompts';
import type { BrandConfig } from '@/lib/brands';
import { getSessionBrand, isLeadOnlySession } from '../sessionBrand';
import { activeNewLiveChatSessionStore } from '../contextStore';
import { getNewLiveChatRuntimeConfig } from '@/actions/newLiveChatHub.actions';
import { formatDisplayPhoneNumber } from '@/lib/leadValidator';
import { getAdvisorEmail } from '@/services/chat/chatFollowUpEmail.service';
import { NewLiveChatAgentState, createNewLiveChatModel, extractMessageText } from './state';
import { buildLiveSessionStateBlock } from './stateBlockBuilder';
import { toTopics } from './stateBlock/stockQuestions';
import { guardReply } from './replyGuards';
import { loadUnifiedLeadAwarenessBySession } from '@/lib/unifiedLeadContext';
import { brandAdvisorName } from '@/lib/brands/advisor';

// ============================================================================
// 2. STAGE EXECUTION NODES & PERSONA INJECTION
// ============================================================================
/** The brand's own advisor (Studio: Michael) wins; otherwise the session's or settings' name (Alex). */
export function resolveActiveAdvisorName(
  config: { advisorPersona?: string; advisorName?: string },
  brand: BrandConfig = getSessionBrand()
): string {
  const storeName = (activeNewLiveChatSessionStore.getStore()?.advisorName || '').trim();
  const configName = (config.advisorName || '').trim();
  return brandAdvisorName(brand, storeName || configName);
}

/**
 * Phone shown to visitors. Brands whose AI places calls show the AI outbound line (so the caller ID
 * matches); lead-only brands show their own office line.
 */
function resolveDisplayPhone(brand: BrandConfig, outboundPhoneNumber?: string): string {
  if (!brand.capabilities.aiOutboundCall) return formatDisplayPhoneNumber(brand.company.phone);
  return formatDisplayPhoneNumber(outboundPhoneNumber || process.env.ADVISOR_PHONE || '+14704878977');
}

/** Contact email shown to visitors: the brand's own mailbox, or the legacy advisor email. */
function resolveBrandContactEmail(brand: BrandConfig): string {
  if (!brand.email.envSuffix) return getAdvisorEmail();
  return (process.env[`SMTP_USER_${brand.email.envSuffix}`] || '').trim();
}

/** Resolves the runtime values substituted into every stage prompt (name, phone, email, brand). */
export function buildStagePromptContext(
  config: {
    advisorPersona?: string;
    advisorName?: string;
    outboundPhoneNumber?: string;
  },
  brand: BrandConfig = getSessionBrand()
): StagePromptContext {
  return {
    advisorName: resolveActiveAdvisorName(config, brand),
    displayPhone: resolveDisplayPhone(brand, config.outboundPhoneNumber),
    advisorEmail: resolveBrandContactEmail(brand),
    companyName: brand.company.legalName,
    companyShort: brand.company.badge,
    companyWebsite: brand.company.websiteLabel.replace(/^www\./, ''),
    portfolioUrl: brand.company.portfolioUrl,
    chatMode: brand.chat.mode,
  };
}

export async function executeStageNode(state: typeof NewLiveChatAgentState.State, stagePrompt: string) {
  const sessionId = activeNewLiveChatSessionStore.getStore()?.sessionId;
  const [config, unifiedAwareness] = await Promise.all([
    getNewLiveChatRuntimeConfig(),
    loadUnifiedLeadAwarenessBySession(sessionId),
  ]);
  const brand = getSessionBrand();
  const model = createNewLiveChatModel(config.model, brand);
  const promptContext = buildStagePromptContext(config, brand);
  const displayPhone = brand.capabilities.aiOutboundCall
    ? formatDisplayPhoneNumber(config.outboundPhoneNumber)
    : promptContext.displayPhone;
  const advisorName = resolveActiveAdvisorName(config, brand);
  const stateBlock = buildLiveSessionStateBlock(
    state.messages,
    displayPhone,
    state.immediateCallConsent,
    {
      visitorIntent: state.visitorIntent,
      advisorName,
      llmExtractedAuthorName: state.llmExtractedAuthorName,
      serviceTrack: state.serviceTrack,
      isIdeaOrEarlyDraft: state.isIdeaOrEarlyDraft,
      isExplicitGhostwritingRequest: state.isExplicitGhostwritingRequest,
      recommendedGhostwritingTier: state.recommendedGhostwritingTier,
      visitorAskingPlanDetails: state.visitorAskingPlanDetails,
      visitorWantsInfoBeforeContact: state.visitorWantsInfoBeforeContact,
      bookTopicKnown: state.bookTopicKnown,
      knownFacts: state.knownFacts,
      contactTiming: state.contactTiming,
    }
  );
  const promptText =
    toTopics(assembleStagePrompt(stagePrompt, promptContext) + stateBlock) +
    (unifiedAwareness ? `\n${unifiedAwareness}` : '') +
    buildFinalModeOverride(promptContext);
  const response = await model.invoke(withSingleSystemPrompt(promptText, state.messages));
  return { messages: [guardReply(response, state)] };
}

/**
 * Gemini accepts one system message, and only first. The history can carry its own (the human notes on the lead),
 * so fold those into the stage prompt instead of sending a second system message, which fails every turn.
 */
function withSingleSystemPrompt(promptText: string, messages: BaseMessage[]): BaseMessage[] {
  const isSystem = (m: BaseMessage) => m._getType() === 'system';
  const notes = messages.filter(isSystem).map((m) => extractMessageText(m)).filter(Boolean);
  return [new SystemMessage([promptText, ...notes].join('\n\n')), ...messages.filter((m) => !isSystem(m))];
}

export async function runDiscoveryPacingStage(state: typeof NewLiveChatAgentState.State) {
  return executeStageNode(state, STAGE_DISCOVERY_PACING_PROMPT);
}

export async function runGhostwritingStage(state: typeof NewLiveChatAgentState.State) {
  return executeStageNode(state, STAGE_GHOSTWRITING_PROMPT);
}

export async function runAudiobookStage(state: typeof NewLiveChatAgentState.State) {
  return executeStageNode(state, STAGE_AUDIOBOOK_PROMPT);
}

export async function runMarketingStage(state: typeof NewLiveChatAgentState.State) {
  return executeStageNode(state, STAGE_MARKETING_PROMPT);
}

export async function runChildrenBookStage(state: typeof NewLiveChatAgentState.State) {
  return executeStageNode(state, STAGE_CHILDREN_BOOK_PROMPT);
}

export async function runPackagePitchStage(state: typeof NewLiveChatAgentState.State) {
  return executeStageNode(state, buildPackagePitchPrompt(state.serviceTrack));
}

export async function runContactCaptureStage(state: typeof NewLiveChatAgentState.State) {
  return executeStageNode(
    state,
    isLeadOnlySession() ? STAGE_CONTACT_CAPTURE_LEAD_ONLY_PROMPT : STAGE_CONTACT_CAPTURE_PROMPT
  );
}

export async function runObjectionHandlingStage(state: typeof NewLiveChatAgentState.State) {
  const lastHuman = [...state.messages].reverse().find((m) => m._getType() === 'human');
  const lastUserText = lastHuman ? extractMessageText(lastHuman) : '';
  return executeStageNode(
    state,
    buildObjectionHandlingPrompt({ serviceTrack: state.serviceTrack, lastUserText })
  );
}

/** Lead-only brands never schedule calls: this stage falls back to their contact capture body. */
export async function runCallSchedulingStage(state: typeof NewLiveChatAgentState.State) {
  return executeStageNode(
    state,
    isLeadOnlySession() ? STAGE_CONTACT_CAPTURE_LEAD_ONLY_PROMPT : STAGE_CALL_SCHEDULING_PROMPT
  );
}

// ============================================================================
// 3. CONDITIONAL ROUTERS
// ============================================================================
export function routeToCurrentStage(state: typeof NewLiveChatAgentState.State) {
  const stage = state.conversationStage || 'DISCOVERY_PACING';
  switch (stage) {
    case 'GHOSTWRITING':
      return 'ghostwriting';
    case 'AUDIOBOOK':
      return 'audiobook';
    case 'MARKETING':
      return 'marketing';
    case 'CHILDREN_BOOK':
      return 'children_book';
    case 'PACKAGE_PITCH':
      return 'package_pitch';
    case 'CONTACT_CAPTURE':
      return 'contact_capture';
    case 'OBJECTION_HANDLING':
      return 'objection_handling';
    case 'CALL_SCHEDULING':
      return 'call_scheduling';
    case 'DISCOVERY_PACING':
    default:
      return 'discovery_pacing';
  }
}

export function shouldContinueToTools(state: typeof NewLiveChatAgentState.State) {
  const lastMessage = state.messages[state.messages.length - 1];
  const hasToolCalls =
    lastMessage &&
    'tool_calls' in lastMessage &&
    Array.isArray((lastMessage as any).tool_calls) &&
    (lastMessage as any).tool_calls.length > 0;

  if (!hasToolCalls) {
    return END;
  }

  // Guard: Avoid endless tool loops within a single turn (max 2 tool rounds per turn)
  const recentToolMessages = state.messages.slice(-4).filter((m) => m._getType() === 'tool');
  if (recentToolMessages.length >= 2) {
    return END;
  }

  return 'tools';
}

