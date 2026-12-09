/**
 * Publishing plan content shared by the proposal emails (and anything else that lists the plans).
 * Pure data: wording here is what authors read, so change it deliberately.
 */

/**
 * Where each plan publishes: the single source for the proposal emails, the live-chat prompts and the voice-agent
 * sync (scripts/sync_elevenlabs_plan_platforms.ts). Kickstarter is AMAZON ONLY.
 */
export const PLAN_PLATFORMS = {
  kickstarter: { short: 'Amazon only', full: 'Amazon only (Kindle eBook, Paperback & Hardcover on Amazon)' },
  nationwide: { short: '5 major platforms', full: '5 major platforms (Amazon Kindle, IngramSpark, Barnes & Noble, Kobo, Walmart)' },
  global: {
    short: '10 global platforms',
    full: '10 global platforms (Amazon, Barnes & Noble, IngramSpark, Google Books, Apple Books, Books Express, KOBO, Draft2Digital, Chapters Indigo, Walmart)',
  },
} as const;

/** Discovery question (chat and voice) that decides between Kickstarter and the multi-platform plans. */
export const PLATFORM_REACH_QUESTION = 'Do you want to publish your book on Amazon only, or on multiple platforms?';

/** Old question the platform question replaced; the chat must never ask it again. */
export const OLD_GOALS_QUESTION = 'What are your main publishing goals for your book?';

/** How the answer to PLATFORM_REACH_QUESTION picks the plan (used later in the normal flow, never as an instant pitch). */
export const PLATFORM_PLAN_MATCH_RULE =
  'Match the plan to where they want the book: Amazon only -> Kickstarter Publishing Plan (Amazon only); multiple platforms -> Nationwide Publishing Plan (5 major platforms); Global Publishing Plan ONLY if they themselves said worldwide or international. Never recommend Kickstarter to an author who wants more than Amazon.';

export const PUBLISHING_STEPS = [
  { num: '1', title: 'Select Plan & Order', desc: 'Select your preferred publishing plan & place your order.' },
  { num: '2', title: 'Submit Manuscript', desc: 'Submit your manuscript to our project team.' },
  { num: '3', title: 'Editing & Typesetting', desc: 'Professional editing, formatting, and typesetting.' },
  { num: '4', title: 'Cover Design', desc: 'Creating custom, eye-catching book cover design.' },
  { num: '5', title: 'Proofreading & Revision', desc: 'Final proofreading and revision for quality assurance.' },
  { num: '6', title: 'Global Publishing', desc: 'Official launch and distribution across worldwide platforms.' },
];

export const KICKSTARTER_FEATURES = [
  'Professional Editing',
  'Professional Formatting according to International Publishing Standards',
  'Typesetting: e-book, Paperback & Hardcover',
  'Proofreading & Final Revision',
  "Experts' Feedback on the Manuscript",
  'Print-on-demand services - No limit on purchases',
  'Unlimited Revisions - Making endless changes',
  `Publication on ${PLAN_PLATFORMS.kickstarter.full}`,
  'Customized Cover Design (front, spine and back)',
  "Author's Profile Creation and Book Profile",
  'Multiple Book Formats - e-book, Paperback & Hardcover',
  'ISBN and Barcode',
  'Dedicated Project Manager',
];

export const NATIONWIDE_FEATURES = [
  'Professional Editing',
  'Professional Formatting according to International Publishing Standards',
  'Typesetting: e-book, Paperback & Hardcover',
  'Proofreading & Final Revision',
  "Experts' Feedback on the Manuscript",
  'Print-on-demand services - No limit on purchases',
  'Unlimited Revisions - Making endless changes',
  `Publication on ${PLAN_PLATFORMS.nationwide.full}`,
  'Customized Cover Design (front, spine and back)',
  "Author's Profile Creation and Book Profile",
  'Multiple Book Formats - e-book, Paperback & Hardcover',
  'Premium ISBN and Barcode',
  'Dedicated Project Manager',
];

export const GLOBAL_FEATURES = [
  'Professional Editing',
  'Professional Formatting according to International Publishing Standards',
  'Typesetting: e-book, Paperback and Hardcover',
  'Professional Proofreading & Final Revision',
  'Authors Central Page: Author Intro on the Platform for Branding',
  'Book Profile & Summary Discussion',
  'Print-on-demand services - No limit of purchase',
  'Book Categorization & Optimization',
  'Keyword Enhancement, Integration, and Optimization',
  `Publishing on ${PLAN_PLATFORMS.global.full}`,
  'Customized Cover Design (front, spine and back)',
  'Multiple Book Formats: eBook, Paperback & Hardcover',
  'Unlimited Revisions',
  'ISBN and Barcode Assignment',
  'Dedicated Project Manager Support',
  'Copyright Registration',
];

export type PublishingPlanKey = 'global' | 'nationwide' | 'kickstarter';

export interface PublishingPlanMeta {
  title: string;
  features: string[];
  /** Label above the title when this plan is sent on its own. */
  singleBadge: string;
}

export const PUBLISHING_PLANS: Record<PublishingPlanKey, PublishingPlanMeta> = {
  global: { title: 'Global Publishing Plan', features: GLOBAL_FEATURES, singleBadge: 'Complete worldwide publishing' },
  nationwide: { title: 'Nationwide Publishing Plan', features: NATIONWIDE_FEATURES, singleBadge: 'Preferred publishing solution' },
  kickstarter: { title: 'Kickstarter Publishing Plan', features: KICKSTARTER_FEATURES, singleBadge: 'Essential author launch kit' },
};
