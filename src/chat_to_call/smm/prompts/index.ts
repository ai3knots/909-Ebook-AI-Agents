/**
 * ============================================================================
 * PROMPTS MODULE INDEX & PRE-BUILT INSTANCES
 * ============================================================================
 * 
 * Central registry for node-wise chat-to-call prompts.
 * Provides granular exports of each stage prompt builder as well as pre-compiled
 * prompt instances for both LIVE (Web Chat / PPC) and SMM (Messenger / Instagram) environments.
 */

// 1. Core Base Identity & Pricing Configurations
export * from './baseIdentity.prompt';

// 2. Individual Conversational Stage Prompt Builders
export * from './initialEngagement.prompt';
export * from './qualifying.prompt';
export * from './valueCreation.prompt';
export * from './contactCapture.prompt';
export * from './plans.prompt';
export * from './scheduling.prompt';

// Import builders and configs for pre-compilation
import {
  LIVE_PRICING,
  SMM_PRICING,
  buildBaseIdentity,
} from './baseIdentity.prompt';
import { buildInitialEngagementPrompt } from './initialEngagement.prompt';
import { buildQualifyingPrompt } from './qualifying.prompt';
import { buildValueCreationPrompt } from './valueCreation.prompt';
import { buildContactCapturePrompt } from './contactCapture.prompt';
import { buildPlansPrompt } from './plans.prompt';
import { buildSchedulingPrompt } from './scheduling.prompt';

// ============================================================================
// PRE-BUILT PROMPT INSTANCES FOR LIVE (Website / PPC / Web Chat)
// ============================================================================
export const BASE_IDENTITY_LIVE = buildBaseIdentity(LIVE_PRICING);
export const STAGE_INITIAL_ENGAGEMENT_PROMPT_LIVE = buildInitialEngagementPrompt(BASE_IDENTITY_LIVE, LIVE_PRICING);
export const STAGE_QUALIFYING_PROMPT_LIVE = buildQualifyingPrompt(BASE_IDENTITY_LIVE, LIVE_PRICING);
export const STAGE_VALUE_CREATION_PROMPT_LIVE = buildValueCreationPrompt(BASE_IDENTITY_LIVE);
export const STAGE_CONTACT_CAPTURE_PROMPT_LIVE = buildContactCapturePrompt(BASE_IDENTITY_LIVE);
export const STAGE_PLANS_PROMPT_LIVE = buildPlansPrompt(BASE_IDENTITY_LIVE, LIVE_PRICING);
export const STAGE_SCHEDULING_PROMPT_LIVE = buildSchedulingPrompt(BASE_IDENTITY_LIVE);

// ============================================================================
// PRE-BUILT PROMPT INSTANCES FOR SMM (Facebook Messenger & Instagram Direct)
// ============================================================================
export const BASE_IDENTITY_SMM = buildBaseIdentity(SMM_PRICING);
export const STAGE_INITIAL_ENGAGEMENT_PROMPT_SMM = buildInitialEngagementPrompt(BASE_IDENTITY_SMM, SMM_PRICING);
export const STAGE_QUALIFYING_PROMPT_SMM = buildQualifyingPrompt(BASE_IDENTITY_SMM, SMM_PRICING);
export const STAGE_VALUE_CREATION_PROMPT_SMM = buildValueCreationPrompt(BASE_IDENTITY_SMM);
export const STAGE_CONTACT_CAPTURE_PROMPT_SMM = buildContactCapturePrompt(BASE_IDENTITY_SMM);
export const STAGE_PLANS_PROMPT_SMM = buildPlansPrompt(BASE_IDENTITY_SMM, SMM_PRICING);
export const STAGE_SCHEDULING_PROMPT_SMM = buildSchedulingPrompt(BASE_IDENTITY_SMM);

export const SMM_STAGE_PROMPTS = {
  INITIAL_ENGAGEMENT: STAGE_INITIAL_ENGAGEMENT_PROMPT_SMM,
  QUALIFYING: STAGE_QUALIFYING_PROMPT_SMM,
  VALUE_CREATION: STAGE_VALUE_CREATION_PROMPT_SMM,
  CONTACT_CAPTURE: STAGE_CONTACT_CAPTURE_PROMPT_SMM,
  PLANS: STAGE_PLANS_PROMPT_SMM,
  SCHEDULING: STAGE_SCHEDULING_PROMPT_SMM,
};

// ============================================================================
// DEFAULT EXPORTS (Defaults to LIVE pricing for backward compatibility)
// ============================================================================
export const BASE_IDENTITY = BASE_IDENTITY_LIVE;
export const STAGE_INITIAL_ENGAGEMENT_PROMPT = STAGE_INITIAL_ENGAGEMENT_PROMPT_LIVE;
export const STAGE_QUALIFYING_PROMPT = STAGE_QUALIFYING_PROMPT_LIVE;
export const STAGE_VALUE_CREATION_PROMPT = STAGE_VALUE_CREATION_PROMPT_LIVE;
export const STAGE_CONTACT_CAPTURE_PROMPT = STAGE_CONTACT_CAPTURE_PROMPT_LIVE;
export const STAGE_PLANS_PROMPT = STAGE_PLANS_PROMPT_LIVE;
export const STAGE_SCHEDULING_PROMPT = STAGE_SCHEDULING_PROMPT_LIVE;
