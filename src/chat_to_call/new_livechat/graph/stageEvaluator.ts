import { z } from 'zod';
import { createGeminiModel } from '@/lib/ai/gemini';
import { SystemMessage } from '@langchain/core/messages';
import { NewLiveChatAgentState, LiveChatVisitorIntent, LiveChatServiceTrack, extractMessageText } from './state';
import { analyzeSessionState, analyzeSchedulingTimezoneState } from './sessionAnalyzer';
import { verifyImmediateCallConsentWithLLM } from '../callConsent';
import { activeNewLiveChatSessionStore } from '../contextStore';
import { getNewLiveChatRuntimeConfig } from '@/actions/newLiveChatHub.actions';
import { judgeContactTiming } from './contactTiming/judgeContactTiming';
import { buildVisitorDigest, knownFactsSchema, mergeKnownFacts } from './knownFacts';
import { getSessionBrand } from '../sessionBrand';

// ============================================================================
// 1. STAGE EVALUATOR NODE (Data-Driven Live Chat Router)
// ============================================================================
export async function evaluateNewLiveStageTransition(state: typeof NewLiveChatAgentState.State) {
  const lastMessage = state.messages[state.messages.length - 1];

  if (!lastMessage || lastMessage._getType() !== 'human') {
    return {};
  }

  const currentStage = state.conversationStage || 'DISCOVERY_PACING';
  const initialAnalysis = analyzeSessionState(state.messages, {
    llmServiceTrack: state.serviceTrack,
    llmIsIdeaOrEarlyDraft: state.isIdeaOrEarlyDraft,
    llmIsExplicitGhostwritingRequest: state.isExplicitGhostwritingRequest,
    llmRecommendedGhostwritingTier: state.recommendedGhostwritingTier,
    llmVisitorAskingPlanDetails: state.visitorAskingPlanDetails,
    llmVisitorWantsInfoBeforeContact: state.visitorWantsInfoBeforeContact,
    llmBookTopicKnown: state.bookTopicKnown,
    llmKnownFacts: state.knownFacts,
  });
  const visitorDigest = buildVisitorDigest(
    state.messages.filter((m) => m._getType() === 'human').map((m) => extractMessageText(m))
  );

  const transitionSchema = z.object({
    knownFacts: knownFactsSchema.describe(
      'What the visitor has ALREADY told us anywhere in the chat (use "All visitor messages so far"). Judge by meaning, not keywords.'
    ),
    nextStage: z.enum([
      'DISCOVERY_PACING',
      'GHOSTWRITING',
      'AUDIOBOOK',
      'MARKETING',
      'CHILDREN_BOOK',
      'PACKAGE_PITCH',
      'CONTACT_CAPTURE',
      'OBJECTION_HANDLING',
      'CALL_SCHEDULING',
    ]),
    serviceTrack: z
      .enum(['PUBLISHING', 'GHOSTWRITING', 'AUDIOBOOK', 'MARKETING_DISTRIBUTION'])
      .describe(
        'Semantic service track judged from the full conversation: AUDIOBOOK when the author wants to produce/sell an Audiobook product (Audible, ACX, Human Narrated or AI Generated audiobook) — INCLUDING bundles that combine an Audiobook with Book Publishing or Ghostwriting (e.g. "Nationwide book publishing + AI generated audiobook" or "ghostwriting + AI audiobook" MUST be AUDIOBOOK so the bundle pricing handles both!). NEVER choose AUDIOBOOK if the author wants us to WRITE their book and mentions providing recorded audio / voice notes as source material for the writer (that is GHOSTWRITING!); GHOSTWRITING when (1) idea stage, (2) few pages under ~18 pages, (3) stuck in writing, (4) complete partial script, OR (5) explicit writer/ghostwriter request (including sharing audio/voice recordings for writing, without requesting an Audiobook product); MARKETING_DISTRIBUTION when asking for book marketing, promotion, bookstores, OR combined publishing and marketing together; PUBLISHING when they already have a completed/substantial manuscript (18+ pages) for editing, cover, formatting, and publishing only. GHOSTWRITING needs the author to have actually SAID one of (1)-(5): the book\'s genre (memoir, autobiography, biography, life story) or "I am working on my book" is NOT a ghostwriting signal. While the manuscript stage is still unknown (they have not said how much is written), choose PUBLISHING so the advisor asks how far along the manuscript is first.'
      ),
    isIdeaOrEarlyDraft: z
      .boolean()
      .describe(
        'True if the author has SAID they have not started writing, only have an idea/memories/notes, are stuck with writer\'s block, or have written fewer than ~18 pages so far; false otherwise. False while the manuscript stage is unknown: "I am working on my autobiography/memoir/book" alone does not say how much is written.'
      ),
    isExplicitGhostwritingRequest: z
      .boolean()
      .describe(
        'True if the author explicitly asks us, a writer, or a ghostwriting team to write or complete their book/story/biography/memoir (including sharing recorded audio/notes for us to write it); false otherwise.'
      ),
    recommendedGhostwritingTier: z
      .enum(['amazon', 'nationwide', 'global'])
      .nullable()
      .describe(
        'When serviceTrack is GHOSTWRITING, the Ghostwriting + Publishing tier that best fits what the author asked for or what was recommended: "amazon" (Amazon-only / simple launch / tight budget), "nationwide" (US retail like Barnes & Noble, IngramSpark, Walmart), or "global" (worldwide/international/all platforms). Null if no tier has been chosen or discussed yet.'
      ),
    visitorAskingPlanDetails: z
      .boolean()
      .describe(
        'True ONLY when the latest visitor message specifically asks for plan/package details, features, or breakdown (e.g. "details please", "tell me more", "what is included", "details of these plans"); FALSE when asking how much you charge or asking for price/cost (e.g. "how much charge", "price please", "what does it cost").'
      ),
    visitorWantsInfoBeforeContact: z
      .boolean()
      .describe(
        'True if the visitor has expressed anywhere in the conversation (and has not yet provided phone/email or agreed to a call) that they want to hold off on a call or get information/details first in chat (e.g. "hold on please - I want information first", "chat first", "not ready for a call yet"); false otherwise.'
      ),
    bookTopicKnown: z
      .boolean()
      .describe(
        'True if the VISITOR (not the advisor) has described, in ANY wording, what the book is about or what kind of book it is, so asking "what is your book about / what genre" again would be redundant. Judge by meaning: "I want to write my journey", "my life story", "how I went from X to Y", "my career/experience/struggle", "about my grandmother" all count (personal journey = memoir/biography); a business how-to, novel idea, kids story, etc. also count. False only if the visitor has said nothing yet about the book\'s subject.'
      ),
    visitorIntent: z
      .enum([
        'NORMAL_CONVERSATION',
        'ASKING_IF_BOT_OR_AI',
        'DEPARTING_OR_BUSY_WITHOUT_CONTACT',
        'DEPARTING_FOLLOWUP_WITHOUT_CONTACT',
        'DEPARTING_AFTER_GIVING_CONTACT',
      ])
      .describe(
        'Semantic intent of the latest visitor message: ASKING_IF_BOT_OR_AI only if directly questioning whether advisor is a bot/AI/robot/automated/real human (a plain "who are you?" is NOT); DEPARTING_OR_BUSY_WITHOUT_CONTACT if visitor expresses they need to leave, step away, run errands, pick up kids, go to dinner, or are busy right now and phone number is NOT captured yet; DEPARTING_FOLLOWUP_WITHOUT_CONTACT if advisor just asked the departing visitor for their contact info/callback time and visitor replied with a short acknowledgement like "Ok", "Sure", "Ok you too", "Thanks" without giving phone/email yet; DEPARTING_AFTER_GIVING_CONTACT if leaving after already providing email or phone; NORMAL_CONVERSATION otherwise.'
      ),
    extractedAuthorName: z
      .string()
      .nullable()
      .describe("The visitor's real human name if stated anywhere in the conversation, otherwise null."),
    reasoning: z.string().describe('Explanation for why this stage, serviceTrack, and visitorIntent were chosen based on conversation context.'),
  });

  const { model: activeModelName } = await getNewLiveChatRuntimeConfig();
  const evaluatorModel = createGeminiModel({
    model: activeModelName,
    temperature: 0,
  }).withStructuredOutput(transitionSchema);

  const prompt = `You are a conversation stage, service track, and semantic intent evaluator for an empirical live chat publishing consultant (${getSessionBrand().company.legalName}).
Evaluate the current conversation and the latest author message carefully.

Current Stage: ${currentStage}
Previous Service Track: ${state.serviceTrack || 'UNDECIDED'}
Known Author Name (Regex): ${initialAnalysis.explicitAuthorName || 'UNKNOWN'}
Phone Number Captured: ${initialAnalysis.leadCaptured ? 'YES' : 'NO'}
Email Captured: ${initialAnalysis.hasEmail ? 'YES' : 'NO'}
Contact Declined Earlier: ${initialAnalysis.contactExplicitlyRefused ? 'YES' : 'NO'}
Book Discovery Complete: ${initialAnalysis.contactHookUnlocked ? 'YES' : 'NO'}
Editing/Cover/Formatting Asked Already: ${initialAnalysis.editingCoverAskedByAI ? 'YES' : 'NO'}
Specific Plan Recommended Already: ${initialAnalysis.specificPlanSuggested || 'NONE'}

All visitor messages so far (oldest first):
${visitorDigest}

Stage Guidelines:
- DISCOVERY_PACING: Welcome greetings, exploring a written/in-progress manuscript (18+ pages), checking page count, editing/cover/formatting, the platform question (Amazon only or multiple platforms), AND recommending 1 matching Publishing Plan.
- GHOSTWRITING: Use whenever serviceTrack is GHOSTWRITING (idea stage, scattered notes, under 18 pages, writer's block, or partial script completion — ONLY when no Audiobook product is requested) during discovery, process explanation, or plan recommendation!
- AUDIOBOOK: Use whenever serviceTrack is AUDIOBOOK (author wants an Audiobook — Human Narrated or AI Generated — standalone or bundled with Publishing/Ghostwriting) during discovery, Audiobook Process explanation, or bundle quote presentation! PRECEDENCE: If an author requests BOTH Ghostwriting/Publishing AND an Audiobook (e.g. "need ghostwriting plus an AI generated audiobook" or "Nationwide publishing + AI audiobook"), serviceTrack MUST be AUDIOBOOK!
- MARKETING: Keep on MARKETING whenever serviceTrack is MARKETING_DISTRIBUTION for discovery, recommending the 2-month or 3-month customized marketing plan, and inviting them to a call (only route to PACKAGE_PITCH on explicit pricing/cost/discount questions)!
- CONTACT_CAPTURE: Use for PUBLISHING / GHOSTWRITING / AUDIOBOOK when (a) Discovery & Goals Complete AND Contact Declined Earlier is NO, OR (b) Specific Plan Recommended Already is set and the author confirms it fits, OR (c) author agrees to a call or consultation but their phone number is NOT yet on file, OR (d) author actively provides an email or phone number in their latest message, OR (e) visitorIntent is DEPARTING_OR_BUSY_WITHOUT_CONTACT or DEPARTING_FOLLOWUP_WITHOUT_CONTACT! (Keep MARKETING_DISTRIBUTION on MARKETING stage rather than CONTACT_CAPTURE during lead capture.)
- CALL_SCHEDULING: Phone number is ALREADY captured AND author confirms ready for an immediate call or provides a specific callback day/time/timezone. (If author says "call me" or provides a callback time but phone number is NOT on file yet, route to CONTACT_CAPTURE!).
- PACKAGE_PITCH: Route here ONLY when the author EXPLICITLY asks how much ${getSessionBrand().company.legalName.replace(/ LLC$/, '')} charges for its services, asks for package pricing, asks for discounts, expresses they cannot afford the price, or asks about installments or deposits.
- CHILDREN_BOOK: Author mentions a children's book, picture book, storybook for kids, coloring book, or asks about illustrations during initial discovery.
- OBJECTION_HANDLING: Author asks if you are a bot/AI, offers a royalty split / partnership, says they have no money to publish, asks sudden questions (company intro, scam/legitimacy/Trustpilot, office visit/location, how to submit manuscript, publishing/ghostwriting process, turnaround time, royalties/copyright, author copies, NDA), or declines sharing contact info for privacy/security without leaving the chat.

Semantic visitorIntent Guidelines (DO NOT rely on exact keywords—evaluate true meaning!):
- ASKING_IF_BOT_OR_AI: Visitor directly asks or tests in any phrasing whether you are a bot, AI, automated assistant, robot, or a real person (e.g. "are you a bot?", "is this AI?", "am I talking to a real person?"). A plain "Who are you?", "Who is this?", "What's your name?" or "Who am I talking to?" is NOT a bot question: that is NORMAL_CONVERSATION.
- DEPARTING_OR_BUSY_WITHOUT_CONTACT: Phone Number Captured is NO AND visitor indicates in any phrasing that they need to leave, step away, pause, go, run errands (e.g. "I gotta run", "I got to go", "pick up the kids and head out", "wife wants to go to dinner", "not right now, I'm stepping out/busy right now"). Note: Wait-a-second replies while staying in chat like "hold on let me check" are NORMAL_CONVERSATION, NOT departure; refusing contact while staying in chat ("not comfortable right now, tell me more here") is NORMAL_CONVERSATION.
- DEPARTING_FOLLOWUP_WITHOUT_CONTACT: Phone Number Captured is NO AND in the immediately preceding turn the advisor responded to the visitor being busy/leaving (e.g. asking to schedule a call or drop their number/email/time) AND the visitor's latest message is just a brief acknowledgment or farewell ("Ok", "Sure", "Alright", "Ok you too", "Thanks") WITHOUT actually giving a phone number or email yet!
- DEPARTING_AFTER_GIVING_CONTACT: Visitor says they have to leave/wrap up AND has already shared an email or phone number in the conversation.
- NORMAL_CONVERSATION: All other normal publishing discovery, pricing, objection, or scheduling turns.`;

  try {
    // Gemini takes one system message, first: drop any from the history (the human notes on the lead).
    const history = state.messages.filter((m) => m._getType() !== 'system').slice(-8);
    const consentTurns = state.messages
      .map((m) => {
        const t = m._getType();
        if (t !== 'human' && t !== 'ai') return null;
        return { role: t === 'human' ? 'user' : 'agent', content: extractMessageText(m) };
      })
      .filter((x): x is { role: string; content: string } => Boolean(x && x.content));

    const [result, consentResult, contactTiming] = await Promise.all([
      evaluatorModel.invoke([
        new SystemMessage(prompt),
        ...history,
      ]),
      initialAnalysis.leadCaptured
        ? verifyImmediateCallConsentWithLLM(consentTurns, activeModelName)
        : Promise.resolve({
            consented: false,
            decision: 'NOT_CONSENTED' as const,
            reason: 'No phone number in conversation yet.',
          }),
      judgeContactTiming(state.messages, activeModelName),
    ]);

    const resolvedServiceTrack: LiveChatServiceTrack = initialAnalysis.isAudiobookFlow
      ? 'AUDIOBOOK'
      : initialAnalysis.isMarketingFlow
        ? 'MARKETING_DISTRIBUTION'
        : result.serviceTrack || 'PUBLISHING';
    const mergedKnownFacts = mergeKnownFacts(state.knownFacts, result.knownFacts);
    const sessionAnalysis = analyzeSessionState(state.messages, {
      llmServiceTrack: resolvedServiceTrack,
      llmIsIdeaOrEarlyDraft: Boolean(result.isIdeaOrEarlyDraft),
      llmIsExplicitGhostwritingRequest: Boolean(result.isExplicitGhostwritingRequest),
      llmRecommendedGhostwritingTier: result.recommendedGhostwritingTier ?? null,
      llmVisitorAskingPlanDetails: Boolean(result.visitorAskingPlanDetails),
      llmVisitorWantsInfoBeforeContact: Boolean(result.visitorWantsInfoBeforeContact),
      llmBookTopicKnown: Boolean(result.bookTopicKnown) || state.bookTopicKnown,
      llmKnownFacts: mergedKnownFacts,
      llmContactTiming: contactTiming,
    });

    const immediateCallConsent = Boolean(consentResult?.consented);
    const store = activeNewLiveChatSessionStore.getStore();
    if (store) {
      store.immediateCallConsent = immediateCallConsent;
      store.turnTrace = {
        ...store.turnTrace,
        serviceTrack: resolvedServiceTrack,
        intent: result.visitorIntent || 'NORMAL_CONVERSATION',
        topicKnown: sessionAnalysis.genreAnswered,
      };
      if (result.extractedAuthorName) {
        store.llmExtractedAuthorName = result.extractedAuthorName;
      }
    }

    let nextStage = result.nextStage;
    const detectedIntent: LiveChatVisitorIntent = result.visitorIntent || 'NORMAL_CONVERSATION';
    const lastAITextForRouting =
      state.messages
        .filter((m) => m._getType() === 'ai')
        .slice(-1)
        .map((m) => extractMessageText(m))[0] || '';
    const tzStateForRouting = analyzeSchedulingTimezoneState(
      state.messages,
      sessionAnalysis.lastHumanText,
      lastAITextForRouting
    );

    if (
      (detectedIntent === 'DEPARTING_OR_BUSY_WITHOUT_CONTACT' ||
        detectedIntent === 'DEPARTING_FOLLOWUP_WITHOUT_CONTACT') &&
      !sessionAnalysis.leadCaptured
    ) {
      nextStage = 'CONTACT_CAPTURE';
    } else if (detectedIntent === 'ASKING_IF_BOT_OR_AI') {
      nextStage = 'OBJECTION_HANDLING';
    } else if (
      (sessionAnalysis.leadCaptured || sessionAnalysis.hasPhone || sessionAnalysis.lastTurnHasContact) &&
      (tzStateForRouting.lastTurnHasClockTime || tzStateForRouting.timezoneProvidedAfterClockTime)
    ) {
      nextStage = 'CALL_SCHEDULING';
    }

    const discoveryFallbackStage = sessionAnalysis.isAudiobookFlow
      ? 'AUDIOBOOK'
      : sessionAnalysis.isMarketingFlow
        ? 'MARKETING'
        : sessionAnalysis.isGhostwritingFlow
          ? 'GHOSTWRITING'
          : 'DISCOVERY_PACING';

    // Never jump to CONTACT_CAPTURE before Book Discovery is complete (unless visitor actively sent phone/email or is departing)
    if (
      nextStage === 'CONTACT_CAPTURE' &&
      !sessionAnalysis.contactHookUnlocked &&
      !sessionAnalysis.lastTurnHasContact &&
      detectedIntent !== 'DEPARTING_OR_BUSY_WITHOUT_CONTACT' &&
      detectedIntent !== 'DEPARTING_FOLLOWUP_WITHOUT_CONTACT'
    ) {
      nextStage = discoveryFallbackStage;
    }

    // If visitor asked pricing early ($399-$2,999) and just answered Goals, let DISCOVERY_PACING deliver the 1 Plan + Standard Price + Contact Hook cleanly
    if (
      nextStage === 'CONTACT_CAPTURE' &&
      sessionAnalysis.priceRangeAlreadyGiven &&
      sessionAnalysis.goalsAnswered &&
      !sessionAnalysis.specificPlanSuggested &&
      !sessionAnalysis.allThreePlansAlreadyShown &&
      !sessionAnalysis.lastTurnHasContact &&
      detectedIntent === 'NORMAL_CONVERSATION'
    ) {
      nextStage = discoveryFallbackStage;
    }

    if (
      nextStage === 'CONTACT_CAPTURE' &&
      sessionAnalysis.contactExplicitlyRefused &&
      !sessionAnalysis.specificPlanSuggested &&
      !sessionAnalysis.lastTurnHasContact &&
      detectedIntent === 'NORMAL_CONVERSATION'
    ) {
      nextStage = discoveryFallbackStage;
    }

    // After a decline, keep the author on their service track instead of the contact-capture script.
    if (nextStage === 'CONTACT_CAPTURE' && sessionAnalysis.contactMove !== 'NORMAL') {
      nextStage = discoveryFallbackStage;
    }

    if (nextStage === 'PACKAGE_PITCH' && !sessionAnalysis.userExplicitlyAskingPricingOrBudget) {
      nextStage = discoveryFallbackStage;
    }

    // Keep dedicated tracks on their specialized prompt nodes
    if (nextStage === 'DISCOVERY_PACING' && sessionAnalysis.isAudiobookFlow) {
      nextStage = 'AUDIOBOOK';
    } else if (nextStage === 'DISCOVERY_PACING' && sessionAnalysis.isMarketingFlow) {
      nextStage = 'MARKETING';
    } else if (nextStage === 'DISCOVERY_PACING' && sessionAnalysis.isGhostwritingFlow) {
      nextStage = 'GHOSTWRITING';
    }

    // Programmatic Safety: Never route to CALL_SCHEDULING if Phone Number is not yet captured!
    if (nextStage === 'CALL_SCHEDULING' && !sessionAnalysis.leadCaptured && !sessionAnalysis.lastTurnHasContact) {
      nextStage = 'CONTACT_CAPTURE';
    }

    return {
      conversationStage: nextStage,
      immediateCallConsent,
      visitorIntent: detectedIntent,
      llmExtractedAuthorName: result.extractedAuthorName || null,
      serviceTrack: resolvedServiceTrack,
      isIdeaOrEarlyDraft: Boolean(result.isIdeaOrEarlyDraft),
      isExplicitGhostwritingRequest: Boolean(result.isExplicitGhostwritingRequest),
      recommendedGhostwritingTier: result.recommendedGhostwritingTier ?? null,
      visitorAskingPlanDetails: Boolean(result.visitorAskingPlanDetails),
      visitorWantsInfoBeforeContact: Boolean(result.visitorWantsInfoBeforeContact),
      bookTopicKnown: Boolean(result.bookTopicKnown),
      knownFacts: mergedKnownFacts,
      contactTiming,
    };
  } catch (error) {
    console.warn('⚠️ [New Live Chat Router] Stage transition fallback to current stage:', error);
    const store = activeNewLiveChatSessionStore.getStore();
    if (store) {
      store.immediateCallConsent = false;
    }
    return {
      conversationStage: currentStage,
      immediateCallConsent: false,
      visitorIntent: 'NORMAL_CONVERSATION' as LiveChatVisitorIntent,
      contactTiming: null,
    };
  }
}

