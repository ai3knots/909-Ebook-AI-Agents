export * from './baseIdentity.prompt';
export * from './initialEngagement.prompt';
export * from './qualifying.prompt';
export * from './valueCreation.prompt';
export * from './contactCapture.prompt';
export * from './plans.prompt';
export * from './scheduling.prompt';

import { BASE_IDENTITY_LIVE, LIVE_PRICING } from './baseIdentity.prompt';
import { STAGE_INITIAL_ENGAGEMENT_PROMPT_LIVE } from './initialEngagement.prompt';
import { STAGE_QUALIFYING_PROMPT_LIVE } from './qualifying.prompt';
import { STAGE_VALUE_CREATION_PROMPT_LIVE } from './valueCreation.prompt';
import { STAGE_CONTACT_CAPTURE_PROMPT_LIVE } from './contactCapture.prompt';
import { STAGE_PLANS_PROMPT_LIVE } from './plans.prompt';
import { STAGE_SCHEDULING_PROMPT_LIVE } from './scheduling.prompt';

export const LIVE_STAGE_PROMPTS = {
  INITIAL_ENGAGEMENT: STAGE_INITIAL_ENGAGEMENT_PROMPT_LIVE,
  QUALIFYING: STAGE_QUALIFYING_PROMPT_LIVE,
  VALUE_CREATION: STAGE_VALUE_CREATION_PROMPT_LIVE,
  CONTACT_CAPTURE: STAGE_CONTACT_CAPTURE_PROMPT_LIVE,
  PLANS: STAGE_PLANS_PROMPT_LIVE,
  SCHEDULING: STAGE_SCHEDULING_PROMPT_LIVE,
};
