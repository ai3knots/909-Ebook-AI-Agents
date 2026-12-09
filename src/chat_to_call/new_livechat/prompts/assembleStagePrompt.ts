import { BASE_IDENTITY_NEW_LIVE } from './baseIdentity.prompt';
import { buildPersonaHeader } from './personaHeader';
import { renderPromptTemplate, type StagePromptContext } from './promptContext';
import { BASE_IDENTITY_LEAD_ONLY, buildLeadOnlyPersonaHeader, LEAD_ONLY_FINAL_OVERRIDE } from './leadOnly';

/**
 * Builds the static part of a stage system prompt: persona header + shared base identity + the
 * stage-specific body, with advisor and brand values substituted in a single pass.
 *
 * The base identity is prepended exactly once here (stage files hold only their own body), and
 * everything before the stage body is identical across stages, so the shared prefix stays stable
 * for provider-side prompt caching. The dynamic [LIVE SESSION STATE] block is appended by the caller.
 *
 * Lead-only brands swap the persona and base identity (a specialist calls back, nobody dials).
 */
export function assembleStagePrompt(stageBody: string, ctx: StagePromptContext): string {
  if (ctx.chatMode === 'lead_only') {
    return buildLeadOnlyPersonaHeader(ctx) + renderPromptTemplate(`${BASE_IDENTITY_LEAD_ONLY}\n${stageBody}`, ctx);
  }
  return buildPersonaHeader(ctx) + renderPromptTemplate(`${BASE_IDENTITY_NEW_LIVE}\n${stageBody}`, ctx);
}

/**
 * Closing block appended after [LIVE SESSION STATE] so it takes priority over shared call-first
 * directives. Empty for call-first brands.
 */
export function buildFinalModeOverride(ctx: StagePromptContext): string {
  return ctx.chatMode === 'lead_only' ? renderPromptTemplate(LEAD_ONLY_FINAL_OVERRIDE, ctx) : '';
}
