import { BaseMessage } from '@langchain/core/messages';
import { extractMessageText } from './state';

export type LiveChatServiceTrack =
  | 'PUBLISHING'
  | 'GHOSTWRITING'
  | 'AUDIOBOOK'
  | 'MARKETING_DISTRIBUTION';

export type GhostwritingPlanName =
  | 'Ghostwriting + Amazon Publishing Plan'
  | 'Nationwide Ghostwriting + Publishing Plan'
  | 'Global Ghostwriting + Publishing Plan';

export interface GhostwritingStateAnalysis {
  isIdeaOrFewPagesCue: boolean;
  isExplicitGhostwritingCue: boolean;
  isExplicitWriteAndPublishCue: boolean;
  isGhostwritingFlow: boolean;
  ghostwritingProcessShared: boolean;
  ghostwritingScopeAnswered: boolean;
  ghostwritingPlatformAnswered: boolean;
  recommendedGhostwritingTier: 'amazon' | 'nationwide' | 'global' | null;
  specificGhostwritingPlanSuggested: GhostwritingPlanName | null;
  allThreeGhostwritingPlansAlreadyShown: boolean;
  nationwideGhostwritingAlreadyPitched: boolean;
  ghostwritingPriceRangeAlreadyGiven: boolean;
  ghostwritingStandardPriceAlreadyGiven: boolean;
  ghostwritingCourtesyAlreadyGiven: boolean;
  nextMissingGhostwritingQuestion: string;
}

const GHOSTWRITING_PROCESS_ASK_REGEX =
  /\b(how (?:does|do) (?:the |your |this )?(?:process|ghostwriting|it) work|what (?:is|are) (?:the |your )?(?:process|steps?)|explain (?:the )?(?:process|steps?)|walk me through (?:the )?process|start to finish)\b/i;

const GHOSTWRITING_TIER_PRICING: Record<
  'amazon' | 'nationwide' | 'global',
  { planLabel: GhostwritingPlanName; standard: string; courtesy: string }
> = {
  global: { planLabel: 'Global Ghostwriting + Publishing Plan', standard: '$1,899', courtesy: '$1,499' },
  nationwide: { planLabel: 'Nationwide Ghostwriting + Publishing Plan', standard: '$1,499', courtesy: '$1,299' },
  amazon: { planLabel: 'Ghostwriting + Amazon Publishing Plan', standard: '$1,099', courtesy: '$999' },
};

/** Returns standard and Final Courtesy rates for a Ghostwriting + Publishing tier. */
export function getGhostwritingTierPricing(planName: string | null) {
  if (planName === 'Global Ghostwriting + Publishing Plan') return GHOSTWRITING_TIER_PRICING.global;
  if (planName === 'Nationwide Ghostwriting + Publishing Plan') return GHOSTWRITING_TIER_PRICING.nationwide;
  return GHOSTWRITING_TIER_PRICING.amazon;
}

function resolveIsGhostwritingFlow(opts: {
  llmServiceTrack?: LiveChatServiceTrack | null;
  isMarketingOrDistributionFlow: boolean;
  isExplicitGhostwritingCue: boolean;
  isIdeaOrFewPagesCue: boolean;
  manuscriptCompletedOrWriting: boolean;
}): boolean {
  if (opts.llmServiceTrack === 'GHOSTWRITING') return true;
  if (opts.llmServiceTrack) return false;
  return (
    !opts.isMarketingOrDistributionFlow &&
    (opts.isExplicitGhostwritingCue || (opts.isIdeaOrFewPagesCue && !opts.manuscriptCompletedOrWriting))
  );
}

function analyzeGhostwritingTurns(messages: BaseMessage[], isExplicitGhostwritingCue: boolean) {
  let aiAskedCollab = false;
  let aiAskedLength = false;
  let aiAskedPlatform = false;
  let collabAnswered = isExplicitGhostwritingCue;
  let lengthAnswered = false;
  let platformAnswered = false;

  for (const m of messages) {
    const t = m._getType();
    const txt = extractMessageText(m);
    if (!txt) continue;

    if (t === 'ai') {
      if (/\b(write (?:the |your )?book|ghostwrit|turn your story|collaborate with you|complete the book)\b/i.test(txt)) {
        aiAskedCollab = true;
      }
      if (/\b(how long|target length|how many pages.*envision|70\s*(?:to|-)\s*80\s*pages|length do you have in mind)\b/i.test(txt)) {
        aiAskedLength = true;
      }
      if (/\b(amazon|nationwide|global|worldwide)\b[\s\S]{0,80}\b(platform|reach|publish|distribution|release)\b/i.test(txt)) {
        aiAskedPlatform = true;
      }
      continue;
    }

    if (t === 'human') {
      if (/\b(write it for me|help me write|ghostwrite|yes.*write|complete it|finish it)\b/i.test(txt) || (aiAskedCollab && txt.trim().length >= 2)) {
        collabAnswered = true;
      }
      if (/\b(\d+\s*(?:to|-)\s*\d+\s*pages|\b[5-9]\d\s*pages|\b[1-9]\d{2}\s*pages|short book|full[- ]?length|novella|whole story|full story|complete story)\b/i.test(txt) || (aiAskedLength && txt.trim().length >= 2)) {
        lengthAnswered = true;
      }
      if (/\b(amazon\s*only|just\s*amazon|primarily\s*(?:on\s*)?amazon|nationwide|national|us\s*retail|global|worldwide|international|all\s*platforms)\b/i.test(txt) || (aiAskedPlatform && txt.trim().length >= 2)) {
        platformAnswered = true;
      }
    }
  }

  return { collabAnswered, lengthAnswered, platformAnswered };
}

function resolveNextQuestion(opts: {
  explicitAuthorName: string | null;
  nameAskedByAI?: boolean;
  genreAnswered: boolean;
  collabAnswered: boolean;
  lengthAnswered: boolean;
}): string {
  if (!opts.explicitAuthorName && !opts.nameAskedByAI) return "May I know your name so I know who I'm chatting with?";
  if (!opts.genreAnswered) return 'What kind of story, topic, or genre do you have in mind for your book?';
  if (!opts.collabAnswered) return 'Would you like our ghostwriting team to collaborate with you and turn your story into a complete book?';
  if (!opts.lengthAnswered) return 'Roughly what length do you envision for the finished book (for example, around 70 to 80 pages or longer)?';
  return 'What if we hop on a quick call so I can guide you through the setup and options? Are you free right now? What is your best email and phone number?';
}

/** Analyzes Ghostwriting track eligibility, scope progress, and pricing state. */
export function analyzeGhostwritingState(
  messages: BaseMessage[],
  opts: {
    allHumanText: string;
    allAIText: string;
    explicitAuthorName: string | null;
    nameAskedByAI?: boolean;
    genreAnswered: boolean;
    manuscriptCompletedOrWriting: boolean;
    isMarketingOrDistributionFlow: boolean;
    llmServiceTrack?: LiveChatServiceTrack | null;
    llmIsIdeaOrEarlyDraft?: boolean;
    llmIsExplicitGhostwritingRequest?: boolean;
    llmRecommendedGhostwritingTier?: 'amazon' | 'nationwide' | 'global' | null;
    /** LLM-judged: visitor already answered the target length / asked us to write it. */
    llmLengthKnown?: boolean;
    llmWantsUsToWrite?: boolean;
  }
): GhostwritingStateAnalysis {
  const { allAIText } = opts;
  const isIdeaOrFewPagesCue = Boolean(opts.llmIsIdeaOrEarlyDraft);
  const isExplicitGhostwritingCue = Boolean(opts.llmIsExplicitGhostwritingRequest);
  const isExplicitWriteAndPublishCue = isExplicitGhostwritingCue && /\bpublish(?:ing|ed)?\b/i.test(opts.allHumanText);
  const isGhostwritingFlow = resolveIsGhostwritingFlow({
    ...opts,
    isExplicitGhostwritingCue,
    isIdeaOrFewPagesCue,
  });

  const scanned = analyzeGhostwritingTurns(messages, isExplicitGhostwritingCue);
  const turns = {
    ...scanned,
    collabAnswered: scanned.collabAnswered || Boolean(opts.llmWantsUsToWrite),
    lengthAnswered: scanned.lengthAnswered || Boolean(opts.llmLengthKnown),
  };
  const allThreeShown = /\$1,?099\b/.test(allAIText) && /\$1,?499\b/.test(allAIText) && /\$1,?899\b/.test(allAIText);
  const ghostwritingProcessShared =
    /2\s*business\s*days|two\s*business\s*days/i.test(allAIText) && /3\s*(?:to|-|–|,)\s*4\s*business\s*days/i.test(allAIText);
  const recommendedTier = opts.llmRecommendedGhostwritingTier ?? null;
  const specificPlanSuggested =
    !allThreeShown && recommendedTier ? GHOSTWRITING_TIER_PRICING[recommendedTier].planLabel : null;

  return {
    isIdeaOrFewPagesCue,
    isExplicitGhostwritingCue,
    isExplicitWriteAndPublishCue,
    isGhostwritingFlow,
    ghostwritingProcessShared,
    ghostwritingScopeAnswered:
      (turns.collabAnswered && turns.lengthAnswered) || (isExplicitWriteAndPublishCue && opts.genreAnswered),
    ghostwritingPlatformAnswered: turns.platformAnswered,
    recommendedGhostwritingTier: recommendedTier,
    specificGhostwritingPlanSuggested: specificPlanSuggested,
    allThreeGhostwritingPlansAlreadyShown: allThreeShown,
    nationwideGhostwritingAlreadyPitched: /Nationwide Ghostwriting/i.test(allAIText),
    ghostwritingPriceRangeAlreadyGiven: /starting at \$1,?099|\$1,?099\s*(?:to|-)\s*\$1,?899/i.test(allAIText),
    ghostwritingStandardPriceAlreadyGiven: /\$(?:1,?099|1,?499|1,?899)\b/.test(allAIText),
    ghostwritingCourtesyAlreadyGiven:
      isGhostwritingFlow &&
      (/\b(?:courtesy\s+discount|final\s+courtesy)\b[\s\S]{0,60}\$(?:999|1,?299|1,?499)\b/i.test(allAIText) || /\$1,?299\b/.test(allAIText)),
    nextMissingGhostwritingQuestion: resolveNextQuestion({
      explicitAuthorName: opts.explicitAuthorName,
      nameAskedByAI: opts.nameAskedByAI,
      genreAnswered: opts.genreAnswered,
      collabAnswered: turns.collabAnswered,
      lengthAnswered: turns.lengthAnswered,
    }),
  };
}

interface GwDirectiveInput {
  leadCaptured: boolean;
  hasEmail: boolean;
  contactHookUnlocked: boolean;
  contactExplicitlyRefused: boolean;
  isExplicitGhostwritingCue: boolean;
  isExplicitWriteAndPublishCue: boolean;
  userExplicitlyAskingPricingOrBudget: boolean;
  userCannotAffordCurrentPlan: boolean;
  userAskingAllOrOtherPlans: boolean;
  userAskingToSeePlans: boolean;
  userInsistingOnPrice: boolean;
  priceAskCount: number;
  contactAskTurnCount?: number;
  isHandwrittenManuscript?: boolean;
  lastHumanText: string;
  ghostwritingProcessShared: boolean;
  ghostwritingPlatformAnswered: boolean;
  recommendedGhostwritingTier: 'amazon' | 'nationwide' | 'global' | null;
  specificGhostwritingPlanSuggested: GhostwritingPlanName | null;
  nationwideGhostwritingAlreadyPitched: boolean;
  ghostwritingStandardPriceAlreadyGiven: boolean;
  ghostwritingCourtesyAlreadyGiven: boolean;
  nextMissingGhostwritingQuestion: string;
}

function buildProcessDirective(s: GwDirectiveInput, unlockedHookGuidance: string): string {
  const hasDeadline = /\b(christmas|chrimash|xmas|holiday|deadline|by\s+[a-z]+|how\s+long|how\s+soon|when|weeks?|months?)\b/i.test(s.lastHumanText);
  const timelineNote = hasDeadline
    ? ' Also answer their timeline/deadline directly: our complete ghostwriting and publishing turnaround is typically 4 to 6 weeks, so depending on review speed we can aim right around their target date.'
    : '';
  const followUp = s.contactHookUnlocked ? unlockedHookGuidance : s.nextMissingGhostwritingQuestion;

  return `- GHOSTWRITING PROCESS EXPLANATION DIRECTIVE (HIGHEST PRIORITY): The author explicitly asked how the process works ("${s.lastHumanText}")!
  • Bubble 1: Share a SHORT, crisp Ghostwriting Process summary in ONE cohesive bubble with NO blank lines between bullets (keep each bullet to 1 short line — under 65 words total):
    • Consultation Call: Quick call to capture your story and vision.
    • Outline (2 Business Days): Full book outline sent for your approval.
    • Chapter Writing (3 to 4 Business Days/Chapter): Written chapter by chapter with your review.
    • Cover & Editing: 3 to 4 custom cover options, full editing, and eBook/Paperback/Hardcover formatting.
    • Publishing & Rights: Released under your name with 100% ownership, 100% royalties, and a dedicated PM.
    Use "3 to 4" (NEVER use dashes like "3–4"). NEVER dump the 6-step manuscript-submission publishing process!${timelineNote}
  • Bubble 2: Ask ONLY THIS ONE single follow-up question: "${followUp}"`;
}

function buildPreLeadPricingDirective(
  s: GwDirectiveInput,
  tier: { planLabel: GhostwritingPlanName; standard: string; courtesy: string } | null,
  unlockedHookGuidance: string
): string {
  if (
    s.userCannotAffordCurrentPlan &&
    tier?.planLabel === 'Global Ghostwriting + Publishing Plan' &&
    !s.nationwideGhostwritingAlreadyPitched
  ) {
    return `- GHOSTWRITING STEP-DOWN TO NATIONWIDE ($1,499) DIRECTIVE (NEVER SKIP NATIONWIDE!): Empathize naturally and step down ONE tier to our Nationwide Ghostwriting + Publishing Plan (complete ghostwriting up to 70-80 pages, editing, custom cover, eBook/paperback/hardcover formatting, ISBN, and 5 major US retail platforms, 100% ownership & royalties). Standard rate is $1,499 (STRICT IRON GATE: NEVER skip Nationwide to Amazon $1,099, and NEVER reveal the $1,299 courtesy rate pre-lead!). End with: "Does our Nationwide Ghostwriting + Publishing Plan ($1,499) sound closer to what works for you?"`;
  }
  if (s.userCannotAffordCurrentPlan && tier?.planLabel !== 'Ghostwriting + Amazon Publishing Plan') {
    return `- GHOSTWRITING AFFORDABILITY DOWNSELL DIRECTIVE: Empathize naturally and pivot to our streamlined Ghostwriting + Amazon Publishing Plan (up to 70-80 pages, complete writing, editing, custom cover, eBook/paperback/hardcover formatting, ISBN, Amazon launch, 100% ownership & royalties). Standard rate is $1,099 (STRICT IRON GATE: NEVER reveal the $999 courtesy rate before capturing contact info!). Invite them to share their contact details or jump on a quick consultation call.`;
  }

  const insistsEnough = s.priceAskCount >= 2 || s.userInsistingOnPrice;
  if (!insistsEnough && !s.ghostwritingStandardPriceAlreadyGiven) {
    const handwrittenNote = s.isHandwrittenManuscript
      ? ' Briefly affirm that our ghostwriting team can work directly from their handwritten draft/notes to complete and polish the book.'
      : '';
    const askLine =
      s.contactExplicitlyRefused && (s.contactAskTurnCount || 0) >= 1
        ? ' Ask warmly if they prefer to compare our three reach options (Amazon, Nationwide, or Global) here first, or drop their email/number whenever ready (do NOT repeat "hop on a quick call" verbatim!).'
        : ` You MUST ask for their email, phone number, or a quick call right now using: ${unlockedHookGuidance}`;
    return `- GHOSTWRITING 1ST PRICE ASK (STRICT ZERO-DOLLAR CONTACT-FIRST GATE): The visitor asked for pricing ("${s.lastHumanText}") and we do NOT have their phone number or email yet!
  • STRICT IRON BAN: Output ZERO dollar numbers! NEVER write "$1,099", "$1,499", "$1,899", "$999", "$1,299", or "$399 to $2,999"!
  • STRICT ANTI-REPETITION BAN: Do NOT repeat your previous Amazon/Nationwide/Global question verbatim!${handwrittenNote}
  • Bubble 1: Explain warmly in 1-2 crisp sentences that our ghostwriting and publishing packages are tailored around their book's scope, target length, and platform reach (Amazon, Nationwide, or Global), with 100% ownership and royalties remaining theirs.
  • Bubble 2 (REQUIRED — NEVER OMIT ENDING QUESTION): Always ask for their email, phone number, or a quick call right now using:${askLine}`;
  }

  if (s.userAskingAllOrOtherPlans || !tier) {
    return `- GHOSTWRITING STANDARD PLANS (2ND/3RD INSISTENCE PRE-LEAD): The visitor insisted on knowing pricing without sharing contact info yet. Share ONLY our standard Ghostwriting + Publishing rates cleanly (Ghostwriting + Amazon Publishing: $1,099 up to 70-80 pages | Nationwide Ghostwriting + Publishing: $1,499 | Global Ghostwriting + Publishing: $1,899 — all one-time per book with writing, editing, formatting, custom cover, ISBN, dedicated PM, and 100% ownership & royalties). STRICT IRON GATE: NEVER reveal final courtesy discounts ($999 / $1,299 / $1,499) while phone/email are withheld! Follow up with: ${unlockedHookGuidance}`;
  }

  return `- GHOSTWRITING PRICE INSISTENCE DIRECTIVE (ASKED 2-3 TIMES PRE-LEAD): Reveal ONLY the standard price for ${tier.planLabel} (${tier.standard} one-time per book, with 100% ownership & royalties). STRICT IRON GATE: NEVER reveal the final courtesy discount (${tier.courtesy}) while phone/email are still withheld — mention our publishing director can check courtesy discount eligibility once their author file is set up, and follow: ${unlockedHookGuidance}`;
}

function buildThreeGhostwritingPlansDirective(
  s: GwDirectiveInput,
  unlockedHookGuidance: string
): string {
  const showStandardPrices = s.priceAskCount >= 2 || s.userInsistingOnPrice;
  const priceTag = showStandardPrices
    ? ' (Include standard one-time rates: Amazon $1,099 | Nationwide $1,499 | Global $1,899 — STRICT BAN on courtesy discounts $999/$1,299/$1,499 pre-lead!)'
    : ' (STRICT ZERO DOLLAR GATE: Do NOT quote any dollar prices yet!)';
  const bubble2 = s.contactExplicitlyRefused
    ? 'Ask ONLY this consultative fit question: "Which of these three reach levels fits your book best?" (STRICT BAN: NEVER ask for phone number, email, or a quick call on this turn, and NEVER say "No worries!")'
    : `Ask which of these reach levels fits their book best (or follow ${unlockedHookGuidance} gently if pricing was insisted).`;

  return `- GHOSTWRITING 3-PLAN OVERVIEW DIRECTIVE (HIGHEST PRIORITY FOR "${s.lastHumanText}"):${priceTag}
  • Bubble 1 (MANDATORY — ALWAYS PRESENT EVEN IF BRIEF TIERS WERE MENTIONED BEFORE): Share a SHORT, crisp, accurate 3-plan Ghostwriting + Publishing summary (naming Ghostwriting + Amazon Publishing, Nationwide Ghostwriting + Publishing, and Global Ghostwriting + Publishing, ~65-80 words total, ZERO Publishing-Only platform bleed):
    • Ghostwriting + Amazon Publishing Plan: Up to 70 to 80 pages ghostwriting, 2-day outline, editing, 3 to 4 cover options, eBook/Paperback/Hardcover formatting, ISBN & Amazon launch (100% rights & royalties).
    • Nationwide Ghostwriting + Publishing Plan: Everything above expanded to Nationwide US retail (Amazon, IngramSpark, Barnes & Noble, Kobo, Walmart), unlimited revisions & dedicated PM.
    • Global Ghostwriting + Publishing Plan: Complete ghostwriting + worldwide distribution across global retail platforms, Author Central branding, keyword optimization, copyright registration & dedicated PM.
  • Bubble 2: ${bubble2}`;
}

function buildLeadCloseDirective(
  s: GwDirectiveInput,
  tier: { planLabel: GhostwritingPlanName } | null,
  unlockedHookGuidance: string
): string {
  if (s.userAskingToSeePlans) {
    return buildThreeGhostwritingPlansDirective(s, unlockedHookGuidance);
  }
  if (s.contactExplicitlyRefused) {
    if (!s.ghostwritingPlatformAnswered) {
      return `- GHOSTWRITING POST-REFUSAL PLATFORM QUESTION: The visitor preferred chatting here first instead of sharing contact info. Acknowledge warmly and ask ONLY ONE question: "Are you looking to publish primarily on Amazon, across Nationwide retail platforms, or Worldwide/Global platforms?"`;
    }
    const planGuidance = tier
      ? `Recommend ONLY ${tier.planLabel}`
      : 'Recommend the single Ghostwriting + Publishing tier (Amazon, Nationwide, or Global) that best matches their stated goals';
    return `- GHOSTWRITING POST-REFUSAL PLAN RECOMMENDATION (NO PRICES YET): ${planGuidance} tailored to their story and reach (highlighting writing, 2-day outline, chapter-by-chapter collaboration, 3-4 cover options, formatting, and 100% ownership & royalties — WITHOUT quoting dollar prices!) and end with ONE fit question: "Does this plan cover everything you have in mind for your book?"`;
  }
  if (s.isExplicitWriteAndPublishCue) {
    return `- CLEAR WRITE + PUBLISH DIRECT OFFER & LEAD CAPTURE (CONFIDENT FULL-SERVICE PITCH):
  • STRICT IRON BAN: NEVER ask "Would you like our ghostwriting team to collaborate with you?" — the author ALREADY clearly requested writing and publishing! And STRICT ZERO dollar prices pre-lead!
  • Bubble 1: Confidently affirm we handle both complete ghostwriting and full publishing under one roof for their book — starting with a consultation call and full outline in 2 business days, writing chapter by chapter every 3 to 4 business days with 3 to 4 custom cover options, and completing editing, eBook/Paperback/Hardcover formatting, and full retail publishing while they retain 100% ownership and royalties.
  • Bubble 2 (MANDATORY — NEVER OMIT): Go directly for the Lead/Call using: ${unlockedHookGuidance}`;
  }

  const processWeave = s.ghostwritingProcessShared
    ? 'Acknowledge their story/length goal warmly in 1 brief, calm sentence (NO dollar prices, NO repeating the process already shared!).'
    : 'Acknowledge warmly AND you MUST weave our Ghostwriting Process cleanly in 2 concise sentences right here (consultation call -> outline within 2 business days -> chapter by chapter every 3 to 4 business days -> 3 to 4 custom covers -> editing, formatting & publishing with 100% ownership and royalties — NO dollar prices!).';

  return `- GHOSTWRITING LEAD CAPTURE & CONSULTATION CALL CLOSE (SAME LEAD-GRABBING RULES AS PUBLISHING — DO NOT ASK AMAZON/NATIONWIDE/GLOBAL BEFORE GRABBING THE LEAD!):
  • Bubble 1 (MANDATORY): ${processWeave}
  • Bubble 2 (MANDATORY): Go straight for the Lead using our standard Call/Contact Hook: ${unlockedHookGuidance}`;
}

/** Builds Ghostwriting-specific real-time directives for stateBlockBuilder.ts. */
export function buildGhostwritingStateDirectives(
  s: GwDirectiveInput,
  unlockedHookGuidance: string
): string[] {
  const resolvedPlan =
    s.specificGhostwritingPlanSuggested ||
    (s.recommendedGhostwritingTier ? GHOSTWRITING_TIER_PRICING[s.recommendedGhostwritingTier].planLabel : null);
  const tier = resolvedPlan ? getGhostwritingTierPricing(resolvedPlan) : null;

  if (GHOSTWRITING_PROCESS_ASK_REGEX.test(s.lastHumanText)) {
    return [buildProcessDirective(s, unlockedHookGuidance)];
  }
  const insistingOnPricePreLead =
    !s.leadCaptured && s.userExplicitlyAskingPricingOrBudget && (s.priceAskCount >= 2 || s.userInsistingOnPrice);
  if (!s.leadCaptured && s.userAskingToSeePlans && !insistingOnPricePreLead) {
    return [buildThreeGhostwritingPlansDirective(s, unlockedHookGuidance)];
  }
  if (!s.leadCaptured && s.userExplicitlyAskingPricingOrBudget) {
    return [buildPreLeadPricingDirective(s, tier, unlockedHookGuidance)];
  }
  if (s.leadCaptured && s.userExplicitlyAskingPricingOrBudget) {
    if (!s.ghostwritingStandardPriceAlreadyGiven && !s.userCannotAffordCurrentPlan) {
      const priceHint = tier
        ? `Quote the standard rate for ${tier.planLabel} (${tier.standard} one-time per book — or compare Amazon $1,099 / Nationwide $1,499 / Global $1,899 if asked)`
        : 'Recommend the best-fitting Ghostwriting + Publishing tier for their goals (Amazon $1,099 | Nationwide $1,499 | Global $1,899 one-time per book)';
      return [`- POST-LEAD GHOSTWRITING STANDARD PRICE DIRECTIVE: ${priceHint} and invite them onto the consultation call now or at a scheduled time + timezone.`];
    }
    if (!s.ghostwritingCourtesyAlreadyGiven) {
      const courtesyHint = tier
        ? `offer the final courtesy rate for ${tier.planLabel}: ${tier.courtesy} one-time per book`
        : 'offer the matching final courtesy rate';
      return [`- POST-LEAD GHOSTWRITING COURTESY DISCOUNT DIRECTIVE: Because the author asked for a discount or has budget concerns (and contact IS captured), ${courtesyHint} (Amazon $1,099 -> $999 | Nationwide $1,499 -> $1,299 | Global $1,899 -> $1,499; no deposit or installment figures). Keep phrasing natural and confirm a call time + timezone.`];
    }
  }
  if (!s.contactHookUnlocked) {
    const audioAck = /\b(recorded audio|audio recording|share audio|voice notes?|voice memos?|provide.*audio)\b/i.test(s.lastHumanText)
      ? 'Confirm warmly that yes, sharing recorded audio or voice memos as source material works great for our ghostwriting team so we can capture their story in their own voice! '
      : '';
    const leadIn = s.isExplicitGhostwritingCue
      ? `STRICT BAN: NEVER ask "Would you like our ghostwriting team to collaborate with you?" because they ALREADY asked us to write their book! ${audioAck}Confidently affirm that we handle both complete ghostwriting and publishing together, then ask ONLY: `
      : `${audioAck}Acknowledge their idea/notes warmly in 1 brief sentence, naturally bridge how our ghostwriting team helps turn ideas or partial drafts into a finished book under their name, and ask ONLY THIS ONE single question: `;
    return [`- GHOSTWRITING DISCOVERY DIRECTIVE (STRICTLY ONE QUESTION PER TURN — NO COMPOUND "AND ..." QUESTIONS, NO "Since you..." PREAMBLES): ${leadIn}"${s.nextMissingGhostwritingQuestion}". STRICT BAN: NEVER combine two questions in one turn, NEVER start with "Since you have...", and NEVER ask "how many pages written so far?", "Word vs handwritten?", or "is it already edited?"!`];
  }
  if (!s.leadCaptured && !s.hasEmail) {
    return [buildLeadCloseDirective(s, tier, unlockedHookGuidance)];
  }
  return [];
}
