import type { SessionStateAnalysis } from '../sessionAnalyzer';
import type { LiveChatVisitorIntent } from '../state';
import { formatFriendlyFirstName } from '../nameExtractor';

function buildMultimodalAttachmentGuide(hasImage: boolean): string {
  const kind = hasImage ? 'IMAGE' : 'DOCUMENT';
  return `- MULTIMODAL ATTACHMENT JUST SHARED BY VISITOR (${kind}): Visually acknowledge specific visible details from the image (or filename/excerpt from the document) in Sentence 1 BEFORE moving cleanly to the next single question!
  • Book Cover/Mockup: note visible title/artwork/mood/typography and connect to eBook/Paperback/Hardcover cover specs.
  • Illustration: note visual style/subject and 300 DPI print-ready formatting.
  • Manuscript/Doc: note filename or legible text excerpt and ask the next missing discovery question.`;
}

function describeServiceTrack(s: SessionStateAnalysis): string {
  if (s.isAudiobookFlow) {
    return 'AUDIOBOOK PRODUCTION & BUNDLE (Human Narrated or AI Generated — follow AUDIOBOOK rules; never quote prices before lead capture on 1st price ask; itemize & sum when quoting)';
  }
  if (s.isGhostwritingFlow) {
    return 'GHOSTWRITING + PUBLISHING (Idea-stage / Few pages / Needs Writing — STRICT BAN on asking "how many pages written so far", "digital vs handwritten", or "is it already edited"! NEVER quote Publishing-Only plans)';
  }
  if (s.isMarketingFlow) {
    return s.marketingSubMode === 'PUBLISHING_AND_MARKETING'
      ? 'MARKETING & PUBLISHING BUNDLE (UNPUBLISHED BOOK — STRICT IRON BAN on asking "which platform(s) is it currently published on?"! Run Publishing discovery questions while assuring Marketing is covered, then invite on a quick call for full details)'
      : 'MARKETING ONLY (ALREADY-PUBLISHED BOOK — Ask Book -> Marketing Goals -> Marketing Budget -> invite on a call WITH ZERO PRICES FIRST; if the call is declined keep chatting (1 detail per turn + softly ask email) and share prices only after an email or phone number)';
  }
  return 'PUBLISHING ONLY (Completed/in-progress manuscript — STRICT BAN on pitching Ghostwriting plans unless they ask "which services do you provide")';
}

function describeAuthorName(effectiveAuthorName: string | null, nameAskedByAI: boolean, nameAskDeferred = false): string {
  const firstName = formatFriendlyFirstName(effectiveAuthorName);
  if (firstName) {
    return `${firstName} (Full name on file: ${effectiveAuthorName} — STRICT BAN: NEVER ask for their name again! Address them by first name "${firstName}" ONLY, and use their name sparingly — at most once every 2 to 3 turns, NEVER in every single bubble!)`;
  }
  if (nameAskDeferred) {
    return 'UNKNOWN (TOO EARLY TO ASK: do NOT ask for their name in this reply. Keep helping with their book; the name is asked a few messages into the chat.)';
  }
  if (nameAskedByAI) {
    return 'UNKNOWN — ALREADY ASKED ONCE (STRICT BAN: NEVER ask "May I know your name?" again during discovery! Move straight into helping with their book/service and ask for their name ONLY together with email & phone when capturing the lead!)';
  }
  return 'UNKNOWN (STRICT BAN: NEVER guess their name from their email address!)';
}

function describeKnownBookFacts(s: SessionStateAnalysis): string {
  const formatClause = s.isHandwrittenManuscript
    ? ' | Manuscript Format=HANDWRITTEN (STRICT BAN: NEVER ask if a handwritten manuscript is "already edited" or "already formatted"! Handwritten pages naturally need transcription, professional editing, print/digital formatting, and custom cover design — reassure them we handle all of that and advance directly to the platform question (Amazon only or multiple platforms) or Contact/Call Capture!)'
    : s.manuscriptFormatAnswered
      ? ' | Manuscript Format=DIGITAL'
      : '';
  const editingStatus = s.editingCoverAnswered
    ? 'YES (STRICT BAN on re-asking editing, cover, or formatting!)'
    : 'NO';

  return `Genre=${s.genreAnswered ? 'YES' : 'NO'} | Pages/Length=${s.pagesAnswered ? 'YES' : 'NO'}${formatClause} | Editing/Formatting=${editingStatus}`;
}

function buildCallAndInactivityLines(s: SessionStateAnalysis, activeDisplayPhone: string): string[] {
  if (s.userAskingAboutCallStatus) {
    const lines = [
      `- CALL STATUS CHECK DIRECTIVE (CLIENT ASKING ABOUT CALL STATUS / WAITING / CONFUSION): The author is asking about their call status, waiting, or experiencing connection confusion: "${s.lastHumanText}".`,
      '  STRICT BANS: DO NOT redial! DO NOT repeat "I am dialing your number right now"!',
    ];
    if (s.leadCaptured || s.hasPhone) {
      lines.push(
        '  REPLY INSTRUCTIONS (LEAD RECOGNIZED & CARRIER SPAM NOTICE):',
        `  - The lead is already captured/saved for author ${s.explicitAuthorName || 'Roger'}. RECOGNIZE THEM warmly!`,
        '  - Explain courteously: Mobile carrier spam blockers often automatically screen or send incoming business calls directly to voicemail.',
        `  - Give MPH's direct line to save: "Our line dialed your phone, ${s.explicitAuthorName || 'there'}, but carrier spam filters sometimes block incoming business calls or send them straight to voicemail. Try saving our direct line ${activeDisplayPhone} to your contacts so it rings right through, or feel free to call us directly on this number whenever you're ready! We can also keep chatting right here."`
      );
    } else {
      lines.push('  - DO NOT share the direct phone number before the author\'s lead is saved! Ask for their phone number so we can connect.');
    }
    return lines;
  }

  if (s.lastAgentMessageWasDialing) {
    return [
      '- RECENT CALL DIALED DIRECTIVE: You already notified the author that a call was dispatched!',
      '  STRICT BANS: DO NOT repeat any previous dial message! Keep it short, lively, and conversational (1–2 sentences max). If they\'re waiting, transition right into chat questions.',
    ];
  }
  if (s.lastCallFailedNotice) {
    return [
      '- RECENT CALL FAILED DIRECTIVE: The previous call attempt didn\'t connect.',
      '  STRICT BAN: DO NOT lecture about carrier lines! Keep it short (1 brief sentence): "Looks like that call didn\'t go through! Would you like me to try ringing once more, or should we keep chatting right here?"',
    ];
  }
  if (s.lastAiWasInactivityCheck) {
    return [
      '- INACTIVITY RE-ENGAGEMENT DIRECTIVE: The visitor just replied to our "are you still there?" nudge.',
      '  STRICT BAN: DO NOT repeat "What is your book about, or what genre are you working on?" if that was already asked!',
      '  - If genre was already asked: "Awesome, glad you\'re here! Are you working on fiction, nonfiction, a children\'s book, or something else?"',
      '  - If they just said "hello": "Hey there! Ready to dive into your book? Tell me a little about what you\'re working on!"',
    ];
  }
  return [];
}

/** Builds the structured real-time state header and status lines for the system prompt. */
export function buildStateHeaderLines(opts: {
  s: SessionStateAnalysis;
  resolvedAdvisorName: string;
  visitorIntent: LiveChatVisitorIntent;
  effectiveAuthorName: string | null;
  visitorOfferedRoyaltyOrNoMoney: boolean;
  immediateCallConsent: boolean;
  rotatedHookGuidance: string;
  activeDisplayPhone: string;
}): string[] {
  const {
    s,
    resolvedAdvisorName,
    visitorIntent,
    effectiveAuthorName,
    visitorOfferedRoyaltyOrNoMoney,
    immediateCallConsent,
    rotatedHookGuidance,
    activeDisplayPhone,
  } = opts;

  const servicesOverviewLines = /\b(which services|what services|services (?:do )?you provide|what do you offer)\b/i.test(
    s.lastHumanText
  )
    ? [
        '- SERVICES OVERVIEW ASKED DIRECTIVE (HIGHEST PRIORITY OVER TRACK BANS): The visitor explicitly asked what services MPH provides! In Bubble 1, summarize ALL 7 core services using ALL of these exact words: "We provide full-service publishing support including Ghostwriting, Audiobooks, Professional Editing, Custom Cover Design, Formatting, Retail Publishing & Distribution, and Book Marketing - all with 100% ownership and royalties." ALSO include any active Pricing or Discovery directive below in the same turn (for example, if they also asked pricing/packages, include the "$399 to $2,999 per book" range right after + ask the next single missing question in Bubble 2)!',
      ]
    : [];

  const nextQuestion =
    !s.contactHookUnlocked || s.contactExplicitlyRefused || (s.priceRangeAlreadyGiven && !s.goalsAnswered)
      ? `"${s.nextMissingBookQuestion}"`
      : 'NONE (Book discovery is complete—follow Next Contact/Scheduling Wording Rule!)';

  return [
    '\n\n# [LIVE SESSION STATE — STRICT REAL-TIME ENFORCEMENT]',
    `- Active Consultant Name: ${resolvedAdvisorName}`,
    `- Active Service Track: ${describeServiceTrack(s)}`,
    `- Semantic Visitor Intent (LLM Evaluated): ${visitorIntent}`,
    `- Known Author Name: ${describeAuthorName(effectiveAuthorName, s.nameAskedByAI, s.nameAskDeferred)}`,
    `- Author Offered Royalty-Split or Has No Money: ${visitorOfferedRoyaltyOrNoMoney ? 'YES (STRICT BAN on robotic question repetition! Explain model clearly & offer Kickstarter/payment plan help!)' : 'NO'}`,
    `- Book Discovery Complete: ${s.contactHookUnlocked ? 'YES' : 'NO (DO NOT ask for contact details or a call yet—talk about their book FIRST!)'}`,
    ...servicesOverviewLines,
    `- Already Known Book Facts: ${describeKnownBookFacts(s)}`,
    `- Next Missing Book Question: ${nextQuestion}`,
    `- Phone Number Captured: ${s.leadCaptured ? 'YES (CRM Lead Saved)' : 'NO'}`,
    `- Explicit Immediate Call Consent: ${immediateCallConsent ? 'YES (Author explicitly consented to an immediate call)' : 'NO (STRICT IRON BAN: NEVER invoke "trigger_new_live_outbound_call"! If they shared a phone number, save it via "validate_and_save_lead" and ask if they would like a quick call right now, a scheduled callback, or to keep chatting here.)'}`,
    `- Email Captured: ${s.hasEmail ? 'YES' : 'NO'}`,
    `- Visitor Explicitly Refused Phone Number: ${s.phoneExplicitlyRefused ? 'YES' : 'NO (Visitor did NOT refuse phone!)'}`,
    `- Prior Contact Asks So Far: ${s.contactAskTurnCount} | Prior Live-Call Offers So Far: ${s.liveCallOfferTurnCount}`,
    `- Next Contact/Scheduling Wording Rule: ${rotatedHookGuidance}`,
    `- Client Declined Initial Contact Info: ${s.contactExplicitlyRefused ? 'YES' : 'NO'}`,
    `- Editing/Cover/Formatting Asked Already: ${s.editingCoverAskedByAI ? 'YES' : 'NO'}`,
    `- Platform Question (Amazon only or multiple platforms) Asked Already: ${s.goalsAskedByAI ? 'YES' : 'NO'}`,
    ...(s.lastTurnHasImageAttachment || s.lastTurnHasDocAttachment
      ? [buildMultimodalAttachmentGuide(s.lastTurnHasImageAttachment)]
      : []),
    `- Specific Plan Recommended Currently: ${s.specificPlanSuggested || 'NONE YET'}`,
    `- Single Plan Standard Price Shared Already: ${s.singlePlanPriceAlreadyGiven ? 'YES' : 'NO'}`,
    `- All 3 Retail Plans Shared Already: ${s.allThreePlansAlreadyShown ? 'YES' : 'NO'}`,
    `- "$399 to $2,999" Range Shared Already: ${s.priceRangeAlreadyGiven ? 'YES (NEVER REPEAT!)' : 'NO'}`,
    `- 20% Discount Mentioned Already: ${s.twentyPercentDiscountAlreadyGiven ? 'YES' : 'NO'}`,
    ...buildCallAndInactivityLines(s, activeDisplayPhone),
    '- PER-TURN REMINDERS: Keep replies short & direct (max 2 bubbles, zero corporate preambles); describe a plan briefly (name plus 2 or 3 highlights that matter to them), never the same list twice; never utter "floor", never offer email proactively, keep courtesy discounts & 1st-ask gated prices locked pre-lead (only share standard computed pricing on 2nd+ insistence when directed above), never suggest DIY/free publishing.',
  ];
}
