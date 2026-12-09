export * from './baseIdentity.prompt';
export * from './discoveryPacing.prompt';
export * from './ghostwriting.prompt';
export * from './audiobook.prompt';
export * from './marketing.prompt';
export * from './childrenBook.prompt';
export * from './packagePitch.prompt';
export * from './contactCapture.prompt';
export * from './objectionHandling.prompt';
export * from './callScheduling.prompt';
export * from './promptContext';
export * from './personaHeader';
export * from './assembleStagePrompt';

import {
  BASE_IDENTITY_NEW_LIVE,
  NEW_LIVE_PRICING,
} from './baseIdentity.prompt';
import { STAGE_DISCOVERY_PACING_PROMPT } from './discoveryPacing.prompt';
import { STAGE_GHOSTWRITING_PROMPT } from './ghostwriting.prompt';
import { STAGE_AUDIOBOOK_PROMPT } from './audiobook.prompt';
import { STAGE_MARKETING_PROMPT } from './marketing.prompt';
import { STAGE_CHILDREN_BOOK_PROMPT } from './childrenBook.prompt';
import { STAGE_PACKAGE_PITCH_PROMPT } from './packagePitch.prompt';
import { STAGE_CONTACT_CAPTURE_PROMPT } from './contactCapture.prompt';
import { STAGE_OBJECTION_HANDLING_PROMPT } from './objectionHandling.prompt';
import { STAGE_CALL_SCHEDULING_PROMPT } from './callScheduling.prompt';

export const NEW_LIVE_STAGE_PROMPTS = {
  DISCOVERY_PACING: STAGE_DISCOVERY_PACING_PROMPT,
  GHOSTWRITING: STAGE_GHOSTWRITING_PROMPT,
  AUDIOBOOK: STAGE_AUDIOBOOK_PROMPT,
  MARKETING: STAGE_MARKETING_PROMPT,
  CHILDREN_BOOK: STAGE_CHILDREN_BOOK_PROMPT,
  PACKAGE_PITCH: STAGE_PACKAGE_PITCH_PROMPT,
  CONTACT_CAPTURE: STAGE_CONTACT_CAPTURE_PROMPT,
  OBJECTION_HANDLING: STAGE_OBJECTION_HANDLING_PROMPT,
  CALL_SCHEDULING: STAGE_CALL_SCHEDULING_PROMPT,
};
export * from './leadOnly';
