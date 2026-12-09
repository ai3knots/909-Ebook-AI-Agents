import { BaseMessage } from '@langchain/core/messages';
import {
  calculateAiAudiobookPrice,
  calculateCombinedBundleQuote,
  calculateHumanAudiobookPrice,
  estimatePagesFromWords,
  estimateWordsFromPages,
  extractWordAndPageCounts,
  formatMoneyRange,
  type AudiobookNarrationType,
  type BundleQuoteResult,
  type GhostwritingTierKey,
  type PublishingTierKey,
} from '@/lib/audiobookPricing';
import type { LiveChatServiceTrack } from './ghostwritingHelpers';

export interface AudiobookStateAnalysis {
  isAudiobookCue: boolean;
  isAudiobookFlow: boolean;
  narrationPreference: AudiobookNarrationType | null;
  audiobookWordCount: number | null;
  audiobookPageCount: number | null;
  audiobookLengthAnswered: boolean;
  includesPublishingBundle: boolean;
  selectedPublishingTier: PublishingTierKey | null;
  includesGhostwritingBundle: boolean;
  selectedGhostwritingTier: GhostwritingTierKey | null;
  audiobookProcessShared: boolean;
  audiobookStandardPriceShared: boolean;
  audiobookScopeComplete: boolean;
  audiobookBundleQuote: BundleQuoteResult | null;
  nextMissingAudiobookQuestion: string;
}

const AUDIOBOOK_CUE_REGEX =
  /\b(audio\s*books?|audible|acx|human\s*narrat(?:ed|or|ion)|ai\s*(?:generated|narrat(?:ed|or|ion)|recorded|voice)\s*(?:audio\s*book)?|audio\s*version|narrate\s*my\s*book|voice\s*over)\b/i;

const AUDIOBOOK_PROCESS_ASK_REGEX =
  /\b(how (?:does|do) (?:the |your |an )?audiobook|audiobook process|what (?:is|are) (?:the |your )?(?:process|steps?)|walk me through)\b/i;

/** Detects explicit Audiobook product cues in chat text. */
export function detectAudiobookCue(text: string): boolean {
  return AUDIOBOOK_CUE_REGEX.test(text || '');
}

function detectNarrationPreference(allHumanText: string): AudiobookNarrationType | null {
  if (/\b(human\s*narrat\w*|human\s*voice|human\s*record\w*|real\s*(?:voice|narrator)|studio\s*narrator|voice\s*actor)\b/i.test(allHumanText)) {
    return 'human';
  }
  if (/\b(ai\s*(?:generated|narrat\w*|record\w*|voice)|artificial\s*intelligence\s*voice)\b/i.test(allHumanText)) {
    return 'ai';
  }
  return null;
}

function detectPublishingBundle(allHumanText: string): {
  included: boolean;
  tier: PublishingTierKey | null;
} {
  const included =
    /\b(publish(?:ing)?\s*(?:bundle|too|also|as\s*well|included|plus|\+|and\s*audiobook)|audiobook\s*(?:\+|and|plus|with)\s*(?:book\s*)?publishing|both\s*(?:book\s*)?publishing\s*and\s*audiobook|kickstarter|nationwide|global\s*publishing)\b/i.test(
      allHumanText
    );
  if (!included) return { included: false, tier: null };
  if (/\bglobal|worldwide|international\b/i.test(allHumanText)) return { included: true, tier: 'global' };
  if (/\bkickstarter|amazon\s*only\b/i.test(allHumanText)) return { included: true, tier: 'kickstarter' };
  return { included: true, tier: 'nationwide' };
}

function detectGhostwritingBundle(allHumanText: string): {
  included: boolean;
  tier: GhostwritingTierKey | null;
} {
  const included =
    /\b(ghostwrit\w*|write\s*(?:my|the)\s*book|ideas?\s*(?:only|right\s*now)|haven'?t\s*written|not\s*started\s*writing)\b/i.test(
      allHumanText
    );
  if (!included) return { included: false, tier: null };
  if (/\bglobal|worldwide|international\b/i.test(allHumanText)) return { included: true, tier: 'global' };
  if (/\bnationwide\b/i.test(allHumanText)) return { included: true, tier: 'nationwide' };
  return { included: true, tier: 'amazon' };
}

function resolveIsAudiobookFlow(
  llmServiceTrack: LiveChatServiceTrack | null | undefined,
  isAudiobookCue: boolean,
  isMarketingOrDistributionFlow: boolean
): boolean {
  if (llmServiceTrack === 'AUDIOBOOK') return true;
  if (llmServiceTrack) return false;
  return isAudiobookCue && !isMarketingOrDistributionFlow;
}

function resolveNextAudiobookQuestion(opts: {
  explicitAuthorName: string | null;
  nameAskedByAI?: boolean;
  genreAnswered: boolean;
  audiobookLengthAnswered: boolean;
  narrationPreference: AudiobookNarrationType | null;
}): string {
  if (!opts.explicitAuthorName && !opts.nameAskedByAI) {
    return "May I know your name so I know who I'm chatting with?";
  }
  if (!opts.genreAnswered) {
    return 'What is the title or genre of the book you want turned into an audiobook?';
  }
  if (!opts.audiobookLengthAnswered) {
    return 'Roughly how many words or pages is your book right now?';
  }
  if (!opts.narrationPreference) {
    return 'Would you prefer our **Human Narrated** studio production or an **AI Generated** audiobook?';
  }
  return 'What if we hop on a quick call so I can walk you through the narration options and exact total? Are you free right now? What is your best email and phone number?';
}

/** Analyzes Audiobook scope, narration choice, and combined bundle pricing state. */
export function analyzeAudiobookState(
  _messages: BaseMessage[],
  opts: {
    allHumanText: string;
    allAIText: string;
    explicitAuthorName: string | null;
    nameAskedByAI?: boolean;
    genreAnswered: boolean;
    isMarketingOrDistributionFlow: boolean;
    llmServiceTrack?: LiveChatServiceTrack | null;
  }
): AudiobookStateAnalysis {
  const { allHumanText, allAIText } = opts;
  const isAudiobookCue = detectAudiobookCue(allHumanText);
  const isAudiobookFlow = resolveIsAudiobookFlow(
    opts.llmServiceTrack,
    isAudiobookCue,
    opts.isMarketingOrDistributionFlow
  );

  const narrationPreference = detectNarrationPreference(allHumanText);
  const { wordCount, pageCount } = extractWordAndPageCounts(allHumanText);
  const resolvedWords = wordCount ?? (pageCount ? estimateWordsFromPages(pageCount) : null);
  const resolvedPages = pageCount ?? (wordCount ? estimatePagesFromWords(wordCount) : null);
  const audiobookLengthAnswered = Boolean(resolvedWords || resolvedPages);

  const pub = detectPublishingBundle(allHumanText);
  const gw = detectGhostwritingBundle(allHumanText);
  const audiobookProcessShared = /192\s*kbps/i.test(allAIText) && /\b(audible|acx)\b/i.test(allAIText);
  const audiobookStandardPriceShared =
    /\$(?:500|600|700|900|1,?499|1,?599)\b/i.test(allAIText) || /0\.10\s*(?:to|-)\s*\$?0\.30/i.test(allAIText);

  const audiobookBundleQuote =
    narrationPreference && audiobookLengthAnswered
      ? calculateCombinedBundleQuote({
          narrationType: narrationPreference,
          wordCount: resolvedWords,
          pageCount: resolvedPages,
          includePublishing: pub.included,
          publishingTier: pub.tier,
          includeGhostwriting: gw.included,
          ghostwritingTier: gw.tier,
        })
      : null;

  return {
    isAudiobookCue,
    isAudiobookFlow,
    narrationPreference,
    audiobookWordCount: resolvedWords,
    audiobookPageCount: resolvedPages,
    audiobookLengthAnswered,
    includesPublishingBundle: pub.included,
    selectedPublishingTier: pub.tier,
    includesGhostwritingBundle: gw.included,
    selectedGhostwritingTier: gw.tier,
    audiobookProcessShared,
    audiobookStandardPriceShared,
    audiobookScopeComplete: Boolean(opts.genreAnswered && audiobookLengthAnswered && narrationPreference),
    audiobookBundleQuote,
    nextMissingAudiobookQuestion: resolveNextAudiobookQuestion({
      explicitAuthorName: opts.explicitAuthorName,
      nameAskedByAI: opts.nameAskedByAI,
      genreAnswered: opts.genreAnswered,
      audiobookLengthAnswered,
      narrationPreference,
    }),
  };
}

function buildComparisonOrBundleNote(s: AudiobookStateAnalysis): string {
  if (s.audiobookBundleQuote) {
    return `EXACT CALCULATED QUOTE TO USE (NEVER ALTER MATH OR FORGET SUMMING):\n${s.audiobookBundleQuote.formattedBreakdown}`;
  }
  const pages = s.audiobookPageCount || 200;
  const words = s.audiobookWordCount || estimateWordsFromPages(pages);
  const h = calculateHumanAudiobookPrice(words);
  const ai = calculateAiAudiobookPrice(pages);
  return `CALCULATED COMPARISON FOR ~${words.toLocaleString('en-US')} WORDS (~${pages} PAGES):
• Human Narrated Audiobook: ${words.toLocaleString('en-US')} words × ($0.10 to $0.30) = ${formatMoneyRange(h.minPrice, h.maxPrice)} (includes **Complimentary Book Publishing** if bundled with Book Publishing!)
• AI Generated Audiobook: ${formatMoneyRange(ai.minPrice, ai.maxPrice)} (${ai.tierLabel}) — when bundled with Publishing or Ghostwriting, sum both itemized lines clearly into one Overall Payment Total.`;
}

function buildAudiobookPricingDirective(
  s: AudiobookStateAnalysis & {
    leadCaptured: boolean;
    userInsistingOnPrice: boolean;
    priceAskCount: number;
  },
  unlockedHookGuidance: string
): string {
  if (s.leadCaptured) {
    return `- POST-LEAD AUDIOBOOK PRICING & OVERALL SUM DIRECTIVE: Lead is captured! Share the exact itemized calculation and Overall Payment Total below clearly, and invite them onto a quick call now or ask for their preferred callback time + timezone:\n${buildComparisonOrBundleNote(s)}`;
  }

  const insistsEnough = s.priceAskCount >= 2 || s.userInsistingOnPrice;
  if (!insistsEnough && !s.audiobookStandardPriceShared) {
    return `- AUDIOBOOK 1ST PRICE ASK (STRICT ZERO-DOLLAR CONTACT-FIRST GATE): The author asked for pricing without sharing phone or email yet!
  • STRICT IRON BAN: Output ZERO dollar numbers or "$" signs of any kind! NEVER write "$0", "$0.10", "$0.30", "$4,000", "$12,000", "$500", "$700", "$900", "$399", or ANY "$" figure (if mentioning complimentary publishing, write "complimentary" in words only — NEVER write "$0"!)!
  • Bubble 1: Explain warmly that our Audiobook packages (Human Narrated studio production or AI Generated narration, plus any bundled publishing) are tailored to exact word/page count and narrator style—and note that 100% ownership rights always belong to them.
  • Bubble 2: Go straight for the Lead: ${unlockedHookGuidance}`;
  }

  return `- AUDIOBOOK PRICING INSISTENCE (PRE-LEAD — ITEMIZED SUMMING): Present the exact calculated breakdown below cleanly (itemizing every service and summing into one clear Overall Payment Total; explicitly highlight Complimentary Book Publishing when Human Narrated + Book Publishing applies), then follow up with: ${unlockedHookGuidance}\n${buildComparisonOrBundleNote(s)}`;
}

/** Builds Audiobook-specific real-time state directives for stateBlockBuilder.ts. */
export function buildAudiobookStateDirectives(
  s: AudiobookStateAnalysis & {
    leadCaptured: boolean;
    hasEmail: boolean;
    userExplicitlyAskingPricingOrBudget: boolean;
    userInsistingOnPrice: boolean;
    priceAskCount: number;
    lastHumanText: string;
  },
  unlockedHookGuidance: string
): string[] {
  if (AUDIOBOOK_PROCESS_ASK_REGEX.test(s.lastHumanText)) {
    return [
      `- AUDIOBOOK PROCESS EXPLANATION DIRECTIVE (HIGHEST PRIORITY): Share our complete 9-step Audiobook Process clearly in Bubble 1 (Manuscript prep removing images + pronunciation guide -> Choose a professional narrator -> Sound-treated studio setup -> Multi-session recording -> Editing, noise removal, chapter splits -> Audiobook ISBN & barcode copyright -> MP3 192 kbps+ chapter export -> Quality review -> Audible, ACX, iBooks & iTunes formatting with 100% ownership rights and dedicated PM). In Bubble 2, ask ONLY: "${s.audiobookScopeComplete ? unlockedHookGuidance : s.nextMissingAudiobookQuestion}"`,
    ];
  }

  if (s.userExplicitlyAskingPricingOrBudget) {
    return [buildAudiobookPricingDirective(s, unlockedHookGuidance)];
  }

  if (!s.audiobookScopeComplete) {
    return [
      `- AUDIOBOOK DISCOVERY DIRECTIVE (STRICTLY 1 QUESTION PER TURN — NO "Since you..." PREAMBLE): Acknowledge their message warmly in 1 brief sentence and ask ONLY THIS ONE single missing question: "${s.nextMissingAudiobookQuestion}"`,
    ];
  }

  if (!s.leadCaptured && !s.hasEmail) {
    const processSnippet = s.audiobookProcessShared
      ? 'Acknowledge their book length and narration choice warmly in 1 brief sentence (NO dollar prices yet!).'
      : 'Acknowledge warmly and briefly weave our Audiobook Process in 2 concise sentences (manuscript prep & pronunciation guide -> studio narrator matching or AI narration -> 192 kbps chapter MP3s -> Audiobook ISBN/copyright & distribution to Audible, ACX, iBooks, and iTunes with 100% ownership rights — NO dollar prices yet!).';
    return [
      `- AUDIOBOOK LEAD CAPTURE CLOSE (SAME LEAD-GRABBING RULES AS PUBLISHING):
  • Bubble 1: ${processSnippet}
  • Bubble 2: Go straight for the Lead: ${unlockedHookGuidance}`,
    ];
  }

  return [];
}
