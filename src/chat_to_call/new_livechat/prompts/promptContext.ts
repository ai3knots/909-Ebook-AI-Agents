import type { BrandChatMode } from '@/lib/brands';

/**
 * Values substituted into new_livechat prompt templates.
 *
 * Pure and dependency-free: prompt files stay static text containing `{{TOKENS}}`, and the
 * runtime values (advisor name, display phone, email, brand details) are filled in ONE place by
 * `renderPromptTemplate` — no post-hoc regex patching of finished prompts.
 */
export interface StagePromptContext {
  advisorName: string;
  displayPhone: string;
  advisorEmail: string;
  /** Brand legal name, e.g. "Marketing And Publishing House LLC". */
  companyName: string;
  /** Brand short name, e.g. "MPH". */
  companyShort: string;
  companyWebsite: string;
  portfolioUrl: string;
  /** `call_first` (Alex dials) or `lead_only` (a specialist calls back). */
  chatMode: BrandChatMode;
}

const TOKEN_PATTERN = /\{\{([A-Z_]+)\}\}/g;

function buildTokenValues(ctx: StagePromptContext): Record<string, string> {
  return {
    ADVISOR_NAME: ctx.advisorName,
    ADVISOR_PHONE: ctx.displayPhone,
    ADVISOR_EMAIL: ctx.advisorEmail,
    COMPANY_NAME: ctx.companyName,
    COMPANY_SHORT: ctx.companyShort,
    COMPANY_WEBSITE: ctx.companyWebsite,
    PORTFOLIO_URL: ctx.portfolioUrl,
  };
}

/**
 * Replaces `{{ADVISOR_NAME}}`, `{{ADVISOR_PHONE}}`, `{{ADVISOR_EMAIL}}` and the brand tokens
 * (`{{COMPANY_NAME}}`, `{{COMPANY_SHORT}}`, `{{COMPANY_WEBSITE}}`, `{{PORTFOLIO_URL}}`) in a prompt template.
 * An unknown token throws outside production (so typos are caught early) and is left untouched
 * with a warning in production (so a typo can never break a live chat turn).
 */
export function renderPromptTemplate(template: string, ctx: StagePromptContext): string {
  const values = buildTokenValues(ctx);
  return template.replace(TOKEN_PATTERN, (match, key: string) => {
    if (Object.prototype.hasOwnProperty.call(values, key)) return values[key];
    const message = `[new_livechat prompts] Unknown template token ${match}`;
    if (process.env.NODE_ENV !== 'production') throw new Error(message);
    console.warn(message);
    return match;
  });
}
