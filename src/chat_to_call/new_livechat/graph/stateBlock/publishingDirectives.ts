import type { SessionStateAnalysis } from '../sessionAnalyzer';
import type { LiveChatVisitorIntent } from '../state';
import { getSpecificPlanStandardPrice } from '../contactHooks';
import { buildGhostwritingStateDirectives } from '../ghostwritingHelpers';
import { buildAudiobookStateDirectives } from '../audiobookHelpers';
import { buildMarketingStateDirectives } from '../marketingHelpers';
import { isLeadOnlySession } from '../../sessionBrand';
import { PLAN_PLATFORMS, PLATFORM_PLAN_MATCH_RULE, PLATFORM_REACH_QUESTION } from '@/lib/publishingPlans';

function buildNextStepDownQuestion(plan: string): string {
  if (plan === 'Global Publishing Plan') {
    return 'Does our Global Publishing Plan feel like the right fit for your goals, or would you like to explore our Nationwide option ($999) as well?';
  }
  if (plan === 'Nationwide Publishing Plan') {
    return 'Does our Nationwide Publishing Plan feel like the right fit for your goals, or would you like to explore our streamlined Kickstarter option ($699) as well?';
  }
  return 'Does our Kickstarter Publishing Plan feel like the right fit to get your book published?';
}

function buildPreLeadPublishingPricingDirective(s: SessionStateAnalysis, unlockedHookGuidance: string): string[] {
  if (
    s.userCannotAffordCurrentPlan &&
    s.specificPlanSuggested === 'Global Publishing Plan' &&
    !s.nationwideAlreadyPitched
  ) {
    return [
      '- AFFORDABILITY STEP-DOWN TO NATIONWIDE ($999) DIRECTIVE (NEVER SKIP NATIONWIDE!): The client feels Global ($1,799) is too high. Empathize warmly in 1 short sentence, and step down ONE tier to our **Nationwide Publishing Plan at $999** (covers Paperback, Hardcover, and eBook formats, enhanced retail formatting, custom cover design, Premium ISBN & Barcode, unlimited revisions, dedicated PM, and publication on 5 major platforms: Amazon Kindle, IngramSpark, Barnes & Noble, Kobo, and Walmart — with 100% ownership & royalties). STRICT IRON BANS: DO NOT jump straight to Kickstarter ($699), and DO NOT reveal "$799" without contact info! End with ONE clean fit question: "Does our Nationwide Publishing Plan ($999) sound closer to what works for you?"',
    ];
  }

  if (
    s.userCannotAffordCurrentPlan &&
    s.specificPlanSuggested &&
    s.specificPlanSuggested !== 'Kickstarter Publishing Plan' &&
    !s.kickstarterAlreadyPitched
  ) {
    return [
      `- AFFORDABILITY STEP-DOWN TO KICKSTARTER ($699) DIRECTIVE: The client cannot afford Nationwide ($999). Empathize warmly in 1 short sentence, and introduce our streamlined **Kickstarter Publishing Plan at $699** (covers professional editing, custom cover design, eBook/paperback/hardcover typesetting, official ISBN, and publication on ${PLAN_PLATFORMS.kickstarter.full} — with 100% ownership & royalties; Kickstarter is Amazon only). STRICT IRON GATE: DO NOT reveal "$559" without contact info! End with ONE clean fit question: "Does our streamlined Kickstarter Publishing Plan ($699) sound closer to what works for you?"`,
    ];
  }

  if (s.specificPlanSuggested && !s.userAskingAllOrOtherPlans) {
    const planPrice = getSpecificPlanStandardPrice(s.specificPlanSuggested);
    if (!s.userInsistingOnPrice && !s.singlePlanPriceAlreadyGiven) {
      return [
        `- 1ST PRICE ASK (ATTEMPT CONTACT CAPTURE FIRST) DIRECTIVE: The visitor asked about pricing for ${s.specificPlanSuggested}. Do NOT reveal the price immediately—attempt to earn their contact details first!
Bubble 1: "Our publishing packages are tailored depending on your exact manuscript requirements."
Bubble 2: "What is your best email and phone number so I can prepare your tailored roadmap and breakdown?"`,
      ];
    }
    const nextStepQuestion = buildNextStepDownQuestion(s.specificPlanSuggested);
    return [
      `- PRICING INSISTENCE DIRECTIVE ("PHIR ZID KARE TO PRICING BATA DO"): The visitor insisted on knowing the price without giving contact details! Reveal ONLY the standard price for ${s.specificPlanSuggested} (${planPrice} one-time, 100% royalties and rights belonging to the author) in Bubble 1. STRICT BAN: NEVER skip Nationwide ($999) when quoting Global ($1,799), and NEVER ask about "budget"! In Bubble 2, ask: "${nextStepQuestion}"`,
    ];
  }

  if (s.userAskingAllOrOtherPlans && !s.allThreePlansAlreadyShown) {
    return s.contactHookUnlocked
      ? [
          `- OTHER / ALL PLANS DIRECTIVE: NEVER mention "$399 to $2,999"! Share our 3 Standard Retail Plans with their core deliverables ($699 Kickstarter on ${PLAN_PLATFORMS.kickstarter.short}, $999 Nationwide on ${PLAN_PLATFORMS.nationwide.short} with Paperback+Hardcover+eBook formats, $1,799 Global on 10 platforms with branding & copyright — multiply per-book rates by N if publishing 2+ books) cleanly in Bubble 1, and in Bubble 2 follow this Contact/Scheduling Wording Rule: ${unlockedHookGuidance}`,
        ]
      : [
          `- OTHER / ALL PLANS DIRECTIVE: NEVER mention "$399 to $2,999"! Share our 3 Standard Retail Plans with their core deliverables ($699 Kickstarter on ${PLAN_PLATFORMS.kickstarter.short}, $999 Nationwide on ${PLAN_PLATFORMS.nationwide.short} with Paperback+Hardcover+eBook formats, $1,799 Global on 10 platforms with branding & copyright — multiply per-book rates by N if publishing 2+ books) cleanly in Bubble 1. STRICT BAN: DO NOT ask for full name, email, phone number, or a call yet because you have not discussed their book yet! In Bubble 2, ask which of these plans feels closest to what they need and ask: "${s.nextMissingBookQuestion}"`,
        ];
  }

  if (s.singlePlanPriceAlreadyGiven || s.allThreePlansAlreadyShown) {
    return [
      `- IRON GATE DISCOUNT + ROTATED HOOK DIRECTIVE: NEVER reveal exact discounted dollar figures ($559, $799, $1,439, or $399) while Phone/Email are not captured! Mention calmly that our publishing director can approve a 20% courtesy discount once registered on an author file, and in Bubble 2 follow this Contact/Scheduling Wording Rule: ${unlockedHookGuidance}`,
    ];
  }

  if (!s.priceRangeAlreadyGiven) {
    const rangeBan =
      'STRICT IRON BAN: Say "$399 to $2,999 per book" (for multi-book projects, note pricing applies per book) and NEVER quote specific plan names/prices ($699, $999, $1,799) or multiplied multi-book totals ($1,398, $2,097, $2,997, $5,397) in the same reply as "$399 to $2,999 per book"!';
    const readinessNote =
      'If the visitor already stated their manuscript is ready to publish, frame the range around distribution reach and publishing setup (NEVER say "depending on editing, cover design, and formatting").';
    if (!s.contactHookUnlocked) {
      return [
        `- COLD UPFRONT PRICE ASK (BOOK Q&A FIRST — STRICT ZERO CONTACT/CALL ASK!) DIRECTIVE: Share our "$399 to $2,999 per book" range calmly in Bubble 1. ${rangeBan} STRICT BAN: DO NOT ask for full name, email, phone number, or a call right now! Talk about their book FIRST! In Bubble 2, ask ONLY this single missing discovery question: "${s.nextMissingBookQuestion}"`,
      ];
    }
    if (!s.reachKnown) {
      const goalPrompt = s.goalsAskedByAI
        ? 'To match the best option within that range for your manuscript, are you aiming mainly for global retail distribution or a focused launch?'
        : PLATFORM_REACH_QUESTION;
      return [
        `- MID-DISCOVERY PRICE ASK (BOOK DETAILS ALREADY PROVIDED — NO BACKWARD QUESTIONS!) DIRECTIVE: The visitor already gave their genre, page count, and editing/formatting readiness! STRICT BAN: NEVER re-ask editing, formatting, cover, or page count! In Bubble 1, share our "$399 to $2,999 per book" range calmly tailored to their ready manuscript. ${readinessNote} ${rangeBan} In Bubble 2, ask ONLY: "${goalPrompt}"`,
      ];
    }
    return [
      `- COMPLETE-DISCOVERY PRICE ASK DIRECTIVE: Share our "$399 to $2,999 per book" range calmly in Bubble 1 based on their manuscript details and goals (${readinessNote} ${rangeBan}), then in Bubble 2 follow: "${unlockedHookGuidance}"`,
    ];
  }

  return s.contactHookUnlocked
    ? [
        `- SECOND UPFRONT PRICE ASK DIRECTIVE: NEVER repeat "$399 to $2,999"! Share our 3 Standard Retail Plans ($699 Kickstarter, $999 Nationwide, $1,799 Global — multiply per-book rates by N if publishing 2+ books) in Bubble 1 + follow "${unlockedHookGuidance}" in Bubble 2.`,
      ]
    : [
        `- SECOND UPFRONT PRICE ASK (BOOK Q&A STILL PENDING — NO CONTACT/CALL ASK!) DIRECTIVE: NEVER repeat "$399 to $2,999"! Share our 3 Standard Retail Plans ($699 Kickstarter, $999 Nationwide, $1,799 Global — all with 100% ownership and royalties; multiply per-book rates by N if publishing 2+ books) cleanly in Bubble 1. STRICT BAN: DO NOT ask for full name, email, phone number, or a call yet because you have not discussed their book yet! In Bubble 2, ask which of these plans feels closest to what they need and ask: "${s.nextMissingBookQuestion}"`,
      ];
}

function buildPostRefusalPublishingDirective(s: SessionStateAnalysis): string[] {
  if (s.userAskingToSeePlans) {
    return [
      `- SHARING PUBLISHING PLANS DIRECTIVE (WITH FULL DELIVERABLES): The author asked: "${s.lastHumanText}"! Share the concrete deliverables and platforms of our 3 publishing roadmaps (WITHOUT dollar pricing yet):
Bubble 1:
We offer three publishing roadmaps (all giving you 100% royalties and rights):
1. Kickstarter Plan: Publication on ${PLAN_PLATFORMS.kickstarter.full}, custom cover design, formatting, and official ISBN.
2. Nationwide Plan: Publication on ${PLAN_PLATFORMS.nationwide.full}, enhanced retail formatting, Paperback + Hardcover + eBook formats, premium ISBN, and unlimited revisions.
3. Global Plan: Distribution across 10 global platforms (including Apple Books & Google Books), Author Central branding, keyword optimization, and official copyright registration.

Bubble 2:
Which of those platforms or reach levels sounds like the best fit for your book?`,
    ];
  }
  if (!s.editingCoverAskedByAI) {
    return [
      '- CONSULTATIVE DIRECTIVE: Accept in a few fresh words that you can cover everything here in chat, and ask ONLY whether their manuscript needs professional editing, custom cover design, and formatting.',
    ];
  }
  if (!s.goalsAskedByAI) {
    return [
      '- CONSULTATIVE STEP 1 DIRECTIVE (PLATFORM QUESTION ONLY): Acknowledge calmly and ask ONLY ONE simple question: "' + PLATFORM_REACH_QUESTION + '"',
    ];
  }
  if (!s.specificPlanSuggested) {
    return [
      '- CONSULTATIVE STEP 2 DIRECTIVE (SUGGEST ONLY 1 BEST-FIT PLAN WITH DELIVERABLES): Recommend ONLY the 1 Publishing Plan that matches their goal & manuscript readiness (' + PLATFORM_PLAN_MATCH_RULE + ') with its key deliverables (e.g. for worldwide reach: Global Plan with 10 global platforms including Amazon, Apple Books, Google Books, Barnes & Noble, eBook+Paperback+Hardcover formatting, ISBN, and copyright registration with 100% royalties & rights). End with ONLY this single question: "Does this plan cover everything you have in mind for your book?"',
    ];
  }
  return [];
}

/** Builds flow-specific directives (track delegation, discovery, pricing, and post-lead). */
export function buildFlowDirectives(opts: {
  s: SessionStateAnalysis;
  effectiveAuthorName: string | null;
  unlockedHookGuidance: string;
}): string[] {
  const { s, effectiveAuthorName, unlockedHookGuidance } = opts;

  if (s.incompleteEmailHandle) {
    return [
      `- INCOMPLETE EMAIL HANDLE DIRECTIVE: The visitor typed an incomplete email or username ("${s.lastHumanText}") missing "@" or domain! STRICT BAN: DO NOT attempt to call the email tool and NEVER claim "I have sent the proposal to your email"! Ask: "Thank you! Could you please share your complete email address (including @gmail.com) so I can send the official proposal over?"`,
    ];
  }

  if (
    !effectiveAuthorName &&
    !s.nameAskedByAI &&
    !s.contactHookUnlocked &&
    !s.hasEmail &&
    !s.hasPhone &&
    !s.userExplicitlyAskingPricingOrBudget &&
    !s.userLeavingOrDeparting &&
    !s.contactExplicitlyRefused &&
    !s.lastTurnDeclinedCall
  ) {
    if (isLeadOnlySession()) {
      return [
        '- NAME ASK DIRECTIVE: You do not know the author\'s name yet and the chat is a few messages in. Answer what they said in one short sentence, then ask ONLY: "May I have your name to address you better?" Use exactly those words. Do not ask anything else in the same reply.',
      ];
    }
    return [
      '- NAME-FIRST OPENING DIRECTIVE: You do NOT know the author\'s name yet! Whether they clicked "Published Author", "First-Time Author", or greeted you, acknowledge their reply warmly in 1 brief sentence and ask ONLY for their name: "May I know your name so I know who I\'m chatting with?" STRICT BAN: Do NOT jump ahead to asking about genre, distribution, pages, phone numbers, or calls until you ask their name first!',
    ];
  }

  if (s.needsPublishedVsNewBookClarification) {
    return [
      `- CLARIFY PUBLISHED VS NEW BOOK DIRECTIVE (HIGHEST PRIORITY): The author replied "${s.lastHumanText}" which is ambiguous! STRICT BAN: DO NOT assume they already published their book or mean a "brand new book", NEVER ask "which platform(s) is it currently published on?", and NEVER ask "What genre/topic is your book in?" yet! Reply warmly in 1-2 short sentences: confirm we handle both, and ask ONLY whether this is for a brand new unpublished book they want to publish and market, or for marketing and expanding their already-published book.`,
    ];
  }

  if (s.isAmbiguousLastReply) {
    return [
      `- AMBIGUOUS REPLY CLARIFICATION DIRECTIVE: The author's reply ("${s.lastHumanText}") is undecided or ambiguous. Do NOT assume or advance to the next discovery question yet—warmly reassure them and ask ONE brief clarifying question about what they need before moving on.`,
    ];
  }

  // Marketing handles a declined call itself (call-first -> keep chatting -> price after email), so it never reaches the publishing "Global Plan" decline directive below.
  if (s.isMarketingFlow && !s.userLeavingOrDeparting) {
    return buildMarketingStateDirectives(s, unlockedHookGuidance);
  }

  if (s.userHasTightOrFixedBudget && !s.userLeavingOrDeparting && !s.lastTurnHasContact) {
    return [
      `- FIXED / TIGHT BUDGET RESCUE DIRECTIVE: The author mentioned a fixed or tight budget ("${s.lastHumanText}")! NEVER tell them to self-publish for free. Empathize warmly in 1 brief sentence, suggest the lighter Kickstarter plan with its deliverables, and offer to talk through payment options with our team. NEVER quote a deposit, down payment or installment amount; if asked, say our team confirms payment options once we have their details. ${s.hasEmail || s.hasPhone ? 'Offer a quick call.' : 'Ask for their email or phone number so the team can help.'}`,
    ];
  }

  if (s.hasEmail && !s.leadCaptured && !s.phoneExplicitlyRefused && !s.userExplicitlyAskingPricingOrBudget) {
    return s.explicitAuthorName
      ? [
          `- EMAIL SAVED — ASK FOR PHONE NUMBER ONLY DIRECTIVE: ${s.explicitAuthorName} shared their email address and did NOT refuse sharing a phone number! Call "validate_and_save_lead" with their email (phoneExplicitlyRefused: false). STRICT BAN: NEVER say "Since you prefer to keep things in writing" and NEVER offer to send publishing plans over email! Thank ${s.explicitAuthorName} for their email and ask directly for the best phone number to reach them!`,
        ]
      : [
          '- EMAIL SAVED — ASK FOR FULL NAME & PHONE NUMBER DIRECTIVE: The visitor ONLY typed their email address—they did NOT refuse sharing a phone number and did NOT ask to keep things in writing! Call "validate_and_save_lead" with their email (phoneExplicitlyRefused: false, and DO NOT pass fullName). STRICT BAN: NEVER guess their name from their email address, NEVER say "Since you prefer to keep things in writing", and NEVER offer to send publishing plans to their email! Reply cleanly in 1 bubble: confirm their email is saved and ask directly for their full name and best phone number to reach them!',
        ];
  }

  if (s.isAudiobookFlow && !s.userLeavingOrDeparting && !s.lastTurnDeclinedCall) {
    return buildAudiobookStateDirectives(s, unlockedHookGuidance);
  }
  if (s.isGhostwritingFlow && !s.userLeavingOrDeparting && !s.lastTurnDeclinedCall) {
    return buildGhostwritingStateDirectives(s, unlockedHookGuidance);
  }
  if (!s.leadCaptured && s.userConfirmedPlanFits) {
    return [
      `- POST-PLAN-FIT DIRECTIVE: The client confirmed a plan fit! DO NOT volunteer new prices or contradict earlier discounts! Follow this Contact/Scheduling Wording Rule: ${unlockedHookGuidance}`,
    ];
  }

  if (!s.leadCaptured && s.priceRangeAlreadyGiven && !s.specificPlanSuggested && !s.allThreePlansAlreadyShown && !s.userExplicitlyAskingPricingOrBudget) {
    if (!s.editingCoverAnswered) {
      return [
        `- EARLY-PRICING BOOK DISCOVERY DIRECTIVE: Earlier the author asked about pricing ($399 to $2,999 was shared). Continue calm 1-question book discovery: acknowledge their answer briefly and ask ONLY "${s.nextMissingBookQuestion}" — STRICT BAN: DO NOT ask for full name, email, phone number, or a call yet!`,
      ];
    }
    if (!s.reachKnown) {
      return [
        '- EARLY-PRICING CONSULTATIVE PLATFORM DIRECTIVE: Earlier the author asked about pricing ($399 to $2,999 was shared), and now they have shared their manuscript details! Acknowledge their exact manuscript status accurately in 1 short sentence (if they said their book is finished and does not need editing, confirm we will focus strictly on final publishing setup and distribution; if they need editing/cover, confirm we will handle those) and ask ONLY: "' + PLATFORM_REACH_QUESTION + '" — STRICT BAN: DO NOT ask for contact details yet!',
      ];
    }
    return [
      `- EARLY-PRICING TAILORED PLAN RECOMMENDATION DIRECTIVE: Earlier the author asked about pricing ($399 to $2,999 was shared), and now they have completed book Q&A and answered the platform question (Amazon only or multiple platforms)!
STRICT IRON GATE: DO NOT reveal specific package dollar prices ($1,799, $999, or $699) while contact details are still withheld!
In Bubble 1, recommend ONLY the 1 best-fit Publishing Plan for their goals (${PLATFORM_PLAN_MATCH_RULE}) (e.g. for broad visibility, international reach, or worldwide launch, recommend the **Global Publishing Plan**; for focused online launch, recommend the **Kickstarter Publishing Plan**; explaining the distribution across international platforms, eBook/paperback/hardcover formatting, official ISBN & barcode, Author Central branding, and copyright registration with 100% ownership & royalties WITHOUT quoting any dollar price!).
In Bubble 2, follow this Contact/Scheduling Wording Rule to collect their contact details (full name, best email, phone number) so we can prepare their tailored publishing roadmap and plan breakdown (do not mention pricing): ${unlockedHookGuidance}`,
    ];
  }

  if (
    !s.leadCaptured &&
    !s.hasEmail &&
    s.editingCoverAnswered &&
    s.goalsAnswered &&
    s.bookDiscoveryComplete &&
    !s.priceRangeAlreadyGiven &&
    !s.contactExplicitlyRefused &&
    !s.userExplicitlyAskingPricingOrBudget &&
    s.contactAskTurnCount === 0
  ) {
    return [
      `- INITIAL CONTACT CAPTURE DIRECTIVE (BOOK DISCOVERY COMPLETE): Acknowledge their exact manuscript readiness/needs in 1 calm sentence in Bubble 1, and in Bubble 2 follow Next Contact/Scheduling Wording Rule (${unlockedHookGuidance})${!effectiveAuthorName ? ' — MUST include asking for their FULL NAME along with email and phone number since name is not captured yet!' : '.'}`,
    ];
  }

  if (!s.leadCaptured && s.contactExplicitlyRefused && !s.userExplicitlyAskingPricingOrBudget) {
    return buildPostRefusalPublishingDirective(s);
  }
  if (!s.leadCaptured && s.userExplicitlyAskingPricingOrBudget) {
    return buildPreLeadPublishingPricingDirective(s, unlockedHookGuidance);
  }
  if (s.leadCaptured && s.userExplicitlyAskingPricingOrBudget) {
    if (s.specificPlanSuggested && !s.singlePlanPriceAlreadyGiven && !s.userAskingAllOrOtherPlans) {
      const planPrice = getSpecificPlanStandardPrice(s.specificPlanSuggested);
      return [
        `- POST-LEAD SINGLE PLAN PRICING DIRECTIVE: Quote ONLY ${s.specificPlanSuggested} (${planPrice}) and offer a quick call right now or ask what time + timezone works best!`,
      ];
    }
    if (!s.singlePlanPriceAlreadyGiven && !s.allThreePlansAlreadyShown) {
      return [
        '- POST-LEAD PLANS DIRECTIVE: Share our 3 Standard Publishing Plans ($699 Kickstarter, $999 Nationwide, $1,799 Global) in 1 clean bubble + offer a call now or scheduled time + timezone!',
      ];
    }
    if (!s.twentyPercentDiscountAlreadyGiven) {
      return [
        '- POST-LEAD 20% DISCOUNT DIRECTIVE: Offer a 20% courtesy discount ($559 Kickstarter / $799 Nationwide / $1,439 Global) and ask to connect now or schedule a convenient time + timezone!',
      ];
    }
  }
  return [];
}

/** Builds mandatory timezone confirmation and schedule finalization directives. */
export function buildTimezoneSchedulingDirectives(opts: {
  s: SessionStateAnalysis;
  visitorIntent: LiveChatVisitorIntent;
  effectiveAuthorName: string | null;
  resolvedAdvisorName: string;
  tzState: {
    clockTimeGivenWithoutTimezone: boolean;
    timezoneProvidedAfterClockTime: boolean;
    lastPriorClockTimeMsg: string;
  };
}): string[] {
  const { s, visitorIntent, effectiveAuthorName, resolvedAdvisorName, tzState } = opts;
  if (visitorIntent === 'ASKING_IF_BOT_OR_AI' || (!s.leadCaptured && !s.hasPhone && !s.lastTurnHasContact)) {
    return [];
  }

  if (tzState.clockTimeGivenWithoutTimezone) {
    return [
      `- CRITICAL TIMEZONE CONFIRMATION REQUIRED DIRECTIVE (VISITOR GAVE CLOCK TIME "${s.lastHumanText}" WITHOUT A TIMEZONE!): The visitor specified a clock time ("${s.lastHumanText}") but has NOT stated their time zone yet! You MUST:
  (1) Call "validate_and_save_lead" if not yet saved, and call "schedule_new_followup_call" with their requested day/time in preferredDayTime as a preliminary lock so it is saved in CRM.
  (2) In your reply, NEVER assume Eastern Time silently and NEVER say "You are all set" yet - explicitly ask for their time zone! Reply warmly in 1 bubble:
      "Got it${effectiveAuthorName ? `, ${effectiveAuthorName}` : ''}! Are you in the Eastern time zone, or which time zone are you in${!s.hasEmail ? ', and what is your best email address' : ''}?"`,
    ];
  }

  if (tzState.timezoneProvidedAfterClockTime) {
    return [
      `- CRITICAL TIMEZONE CONFIRMED - FINALIZE SCHEDULE DIRECTIVE: The visitor just confirmed their time zone ("${s.lastHumanText}") for their requested call time ("${tzState.lastPriorClockTimeMsg || 'the requested day/time'}")! You MUST:
  (1) Normalize regional wording to standard US timezone ("Western time" / "Pacific" -> "PST", "Eastern" -> "EST", "Central" -> "CST", "Mountain" -> "MST").
  (2) Immediately call "schedule_new_followup_call" passing BOTH preferredDayTime with the full day/time + normalized timezone (e.g. "${tzState.lastPriorClockTimeMsg ? `${tzState.lastPriorClockTimeMsg} ` : ''}PST") AND the timezone field!
  (3) Confirm warmly in 1 clean bubble mentioning their confirmed time zone and introducing yourself as "${resolvedAdvisorName}, Sr. Publishing Consultant"!`,
    ];
  }

  return [];
}
