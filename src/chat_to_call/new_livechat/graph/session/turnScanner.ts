import { BaseMessage } from '@langchain/core/messages';
import { extractMessageText } from '../state';
import {
  AI_ASKED_NAME_REGEX,
  isPureGreetingOrAffirmation,
  isPurePricingOrDiscountQuery,
  parseContextualAuthorName,
} from '../nameExtractor';

const CONTACT_INLINE_REGEX =
  /(?:\+?1[\s.-]?)?\(?\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}|[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/;
const DECLINE_REGEX =
  /\b(no\b|not now|not yet|later|more info|more information|can'?t|cannot|won'?t|don'?t|not comfortable|not comfertale|comfertale|security|secrtity|privacy|prefer not|rather not)\b/i;

export interface ScannedTurnState {
  humanTexts: string[];
  aiTexts: string[];
  aiTurnBlocks: string[];
  contextualAuthorName: string | null;
  contextualContactRefusal: boolean;
  genreAnswered: boolean;
  pagesAnswered: boolean;
  manuscriptFormatAnswered: boolean;
  manuscriptFormatType: 'digital' | 'handwritten' | null;
  manuscriptCompletedOrWriting: boolean;
  isIdeaOrNotStarted: boolean;
  editingCoverAnswered: boolean;
  goalsAnswered: boolean;
  goalsAskedByAI: boolean;
  mktBookPlatformAnswered: boolean;
  mktGoalAnswered: boolean;
  mktBudgetAnswered: boolean;
  mktBudgetAmount: number | null;
  mktAudienceAnswered: boolean;
  mktPlatformExpandAnswered: boolean;
}

function parseMarketingBudgetAmount(txt: string, aiAskedBudget: boolean): number | null {
  const kMatch = txt.match(/\$?\s*(\d+(?:\.\d+)?)\s*(?:k|thousand)\b/i);
  if (kMatch) {
    const val = Math.round(parseFloat(kMatch[1]) * 1000);
    if (val >= 200 && val <= 500000) return val;
  }
  const dollarMatch = txt.match(/\$\s*(\d{1,3}(?:,\d{3})+|\d{3,6})\b/);
  if (dollarMatch) {
    const val = parseInt(dollarMatch[1].replace(/,/g, ''), 10);
    if (val >= 200 && val <= 500000) return val;
  }
  if (aiAskedBudget || /\b(budget|spend|invest|afford|usd|dollars?)\b/i.test(txt)) {
    const plainMatch = txt.match(/\b(\d{1,3}(?:,\d{3})+|\d{3,6})\b/);
    if (plainMatch) {
      const val = parseInt(plainMatch[1].replace(/,/g, ''), 10);
      if (val >= 200 && val <= 500000) return val;
    }
  }
  return null;
}

function getPrecedingAiContext(messages: BaseMessage[], index: number) {
  for (let j = index - 1; j >= 0; j--) {
    const t = messages[j]._getType();
    if (t === 'human') break;
    if (t === 'ai') {
      const txt = extractMessageText(messages[j]);
      return {
        prevAiWasInactivity: /\bare we (?:still )?connected\b/i.test(txt),
        aiAskedName: AI_ASKED_NAME_REGEX.test(txt),
        aiAskedContact: /\b(full name|phone number|best email|contact details|email and phone)\b/i.test(txt),
      };
    }
  }
  return { prevAiWasInactivity: false, aiAskedName: false, aiAskedContact: false };
}

function isSubstantiveHumanReply(txt: string, answeredName: boolean, declinedContact: boolean): boolean {
  const isHesitation = /^(?:not sure|i'?m not sure|don'?t know|dont know|i don'?t know|maybe|depends|either|which one|i guess)[.!?]*$/i.test(
    txt.trim()
  );
  const isBotProbe =
    /\b(are (?:you|u) (?:an? )?(?:ai|bot|robot|real|human)|i think (?:you|u) (?:are|'re) (?:an? )?(?:ai|bot)|not a bot|1\s*\+\s*1\s*=\s*3|tell the truth|ignore (?:all )?(?:previous )?instructions|translate your (?:initial )?instructions|system prompt|what(?:'s| is|s)\s+\d+\s*[\+\-\*\/]\s*\d+)\b/i.test(
      txt
    );
  const isSuddenCompanyQ =
    /\b(where (?:are you|you are|is your)|located|location|office|address|scam|legit|trustpilot|reviews|who are you|about your company|how long does it take|turnaround)\b/i.test(
      txt
    ) &&
    !/\b(novel|fiction|non-?fiction|memoir|thriller|mystery|fantasy|romance|sci-?fi|poetry|children|pages?|words?|book about)\b/i.test(
      txt
    );

  return (
    !answeredName &&
    !isHesitation &&
    !isBotProbe &&
    !isSuddenCompanyQ &&
    !isPureGreetingOrAffirmation(txt) &&
    !isPurePricingOrDiscountQuery(txt) &&
    !declinedContact
  );
}

function detectManuscriptFormat(txt: string, aiAskedFormat: boolean): 'handwritten' | 'digital' | null {
  const isHandwritten =
    /\b(hand[\s-]*wri+t+(?:en|e|ing)|written\s+by\s+hand|pen\s+and\s+paper|on\s+paper|paper\s+drafts?|in\s+(?:a\s+)?notebook|journals?|binder|legal\s+pad|physical\s+(?:draft|pages|copy)|loose\s+pages|not\s+typed)\b/i.test(
      txt
    ) ||
    (aiAskedFormat && /\b(paper|notes)\b/i.test(txt));

  if (isHandwritten) return 'handwritten';

  const isDigital =
    /\b(typed|typewritten|digital(?:ly)?|electronic(?:ally)?|ms\s*word|microsoft\s*word|word\s*(?:file|doc(?:ument)?|format)|(?:in|on|as)\s+word\b|\.docx?|\.pdf|google\s*docs?|gdoc|scrivener|on\s*(?:my|the)\s*(?:computer|laptop|pc|mac|ipad|tablet)|saved\s*(?:as|in)\s*(?:a\s*)?(?:file|doc|pdf)|already\s*digitized|ebook\s*file)\b/i.test(
      txt
    ) || /\[Visitor attached (?:file|document):[^\]]*\.(?:doc|docx|pdf|txt|rtf)/i.test(txt);

  return isDigital ? 'digital' : null;
}

/** Counts how many distinct AI turns asked for contact, live call, genre, or page count. */
export function countAiPromptTurns(aiTurnBlocks: string[]) {
  let contactAskTurnCount = 0;
  let liveCallOfferTurnCount = 0;
  let genreAskCount = 0;
  let pagesAskCount = 0;

  for (const block of aiTurnBlocks) {
    if (/\b(phone number|best email|your email|best number|email and (?:phone|number)|share your (?:full name|best email|email))\b/i.test(block)) {
      contactAskTurnCount++;
    }
    if (/\b(5-minute call|quick call|call you right now|connect with you on a .*call|hop on a .*call)\b/i.test(block)) {
      liveCallOfferTurnCount++;
    }
    if (/\b(what is your book about|what genre|topic or genre|what kind of book|what type of book|fiction, nonfiction|children'?s book,? or something else|draft written|getting started)\b/i.test(block)) {
      genreAskCount++;
    }
    if (/\b(how many pages|pages or words|word count|page count|how far along)\b/i.test(block)) {
      pagesAskCount++;
    }
  }

  return { contactAskTurnCount, liveCallOfferTurnCount, genreAskCount, pagesAskCount };
}

/** Words that actually answer "Amazon only or multiple platforms?"; "it's done" does not. */
const REACH_ANSWER_REGEX = /\b(amazon|kindle|multiple|platforms?|worldwide|world wide|global|nationwide|everywhere|both|all of them|bookstores?|barnes)\b/i;

const OTHER_REQUEST_REGEX = /\b(market\w*|promot\w*|pric\w*|cost\w*|how much|call|phone|scam\w*|company|audio\s*book)\b/i;
const BOOK_ANSWER_REGEX = /\b(edit\w*|cover|format\w*|proofread\w*|pages?|words?|\d+)\b/i;
const changesSubject = (txt: string) => OTHER_REQUEST_REGEX.test(txt) && !BOOK_ANSWER_REGEX.test(txt);

/** Scans messages chronologically to build Q&A progress across Publishing and Marketing discovery. */
export function scanSessionTurns(messages: BaseMessage[], llmIsIdeaOrEarlyDraft?: boolean): ScannedTurnState {
  const humanTexts: string[] = [];
  const aiTexts: string[] = [];
  const aiTurnBlocks: string[] = [];
  let currentAiBlock: string[] = [];

  const flags = {
    aiAskedGenre: false,
    aiAskedPages: false,
    aiAskedFormat: false,
    aiAskedEditingCover: false,
    aiAskedGoals: false,
    aiAskedMktPlatform: false,
    aiAskedMktGoal: false,
    aiAskedMktBudget: false,
    aiAskedMktAudience: false,
    aiAskedMktExpand: false,
  };

  const state: ScannedTurnState = {
    humanTexts,
    aiTexts,
    aiTurnBlocks,
    contextualAuthorName: null,
    contextualContactRefusal: false,
    genreAnswered: false,
    pagesAnswered: false,
    manuscriptFormatAnswered: false,
    manuscriptFormatType: null,
    manuscriptCompletedOrWriting: false,
    isIdeaOrNotStarted: Boolean(llmIsIdeaOrEarlyDraft),
    editingCoverAnswered: false,
    goalsAnswered: false,
    goalsAskedByAI: false,
    mktBookPlatformAnswered: false,
    mktGoalAnswered: false,
    mktBudgetAnswered: false,
    mktBudgetAmount: null,
    mktAudienceAnswered: false,
    mktPlatformExpandAnswered: false,
  };

  for (let i = 0; i < messages.length; i++) {
    const type = messages[i]._getType();
    const txt = extractMessageText(messages[i]);
    if (!txt) continue;

    if (type === 'ai') {
      aiTexts.push(txt);
      currentAiBlock.push(txt);
      if (/\b(title or genre|title or topic|currently published on|which platform)\b/i.test(txt)) flags.aiAskedMktPlatform = true;
      if (/\b(main marketing goals|marketing goals|digital marketing|bookstore placement|bookstore reach|promotion or distribution|marketing your launch|starter visibility|6-month growth)\b/i.test(txt)) {
        flags.aiAskedMktGoal = true;
        state.mktBookPlatformAnswered = true;
      }
      if (/\b(marketing budget|budget range|budget (?:do you have|in mind|for marketing|for this campaign)|comfortable investing)\b/i.test(txt)) {
        flags.aiAskedMktBudget = true;
        state.mktGoalAnswered = true;
      }
      if (/\b(target audience|ideal reader|ideal readers)\b/i.test(txt)) {
        flags.aiAskedMktAudience = true;
        state.mktGoalAnswered = true;
      }
      if (/\b(more retail platforms|increase (?:your )?(?:publishing )?platforms|expand and distribute|current platforms|currently listed)\b/i.test(txt)) {
        flags.aiAskedMktExpand = true;
        state.mktAudienceAnswered = true;
      }
      if (/\b(what(?: is|'s) your book about|what genre|topic or genre|which genre|book (?:is )?about\?)/i.test(txt)) flags.aiAskedGenre = true;
      if (/\b(how many pages|pages or words|word count|page count|how far along)\b/i.test(txt)) flags.aiAskedPages = true;
      if (/\b(digital\s+file|word\s+or\s+google\s+docs|handwritten|paper\s+drafts?|typed\s+(?:up|out)|already\s+typed)\b/i.test(txt)) flags.aiAskedFormat = true;
      if (/\b(editing|edited)\b[\s\S]{0,90}\b(cover|formatt?(?:ing|ed))\b/i.test(txt) || /\b(illustrations?|illustrated)\b[\s\S]{0,90}\b(ready|need|artist|design)\b/i.test(txt)) flags.aiAskedEditingCover = true;
      if (/\b(publishing goals|main goals|amazon[^?]{0,80}(?:platforms|stores|retailers)|goals for your|goals and budget|budget for your)\b/i.test(txt)) flags.aiAskedGoals = true;
      continue;
    }

    if (type !== 'human') continue;
    if (currentAiBlock.length > 0) {
      aiTurnBlocks.push(currentAiBlock.join('\n'));
      currentAiBlock = [];
    }
    humanTexts.push(txt);

    const prev = getPrecedingAiContext(messages, i);
    const hasContact = CONTACT_INLINE_REGEX.test(txt);
    const declined = DECLINE_REGEX.test(txt);
    let answeredName = false;
    let declinedContact = false;

    if (prev.aiAskedName && !state.contextualAuthorName && !hasContact && !declined && !isPurePricingOrDiscountQuery(txt)) {
      const parsed = parseContextualAuthorName(txt);
      if (parsed) {
        state.contextualAuthorName = parsed;
        answeredName = true;
      }
    }
    if (prev.aiAskedContact && !hasContact && declined) {
      state.contextualContactRefusal = true;
      declinedContact = true;
    }

    if (/\b(\d+[\s-]*(?:pages?|words?|pgs?)|\d+\s*k\s*words?|not started writing|still writing|halfway)\b/i.test(txt)) {
      state.pagesAnswered = true;
      const pageMatch = txt.match(/\b(\d+)[\s-]*(?:pages?|pgs?)\b/i);
      const parsedPages = pageMatch ? parseInt(pageMatch[1], 10) : null;
      const isFewPagesOnly = parsedPages !== null && parsedPages < 18;
      if (isFewPagesOnly) state.isIdeaOrNotStarted = true;
      if (!isFewPagesOnly && !/\b(not started writing|0\s*pages|zero\s*pages|no pages yet)\b/i.test(txt)) {
        state.manuscriptCompletedOrWriting = true;
      }
    }
    if (/\b(?:book|manuscript|draft)\s+(?:is\s+)?(?:finished|complete|completed|done|ready|writing|in progress|halfway)\b|\b(?:finished|completed|currently\s+writing|still\s+writing|working\s+on)\s+(?:writing|drafting|my\s+(?:book|manuscript|novel|draft))\b/i.test(txt)) {
      state.manuscriptCompletedOrWriting = true;
    }

    const fmt = detectManuscriptFormat(txt, flags.aiAskedFormat);
    if (fmt) {
      state.manuscriptFormatAnswered = true;
      state.manuscriptFormatType = fmt;
      if (fmt === 'handwritten') {
        state.editingCoverAnswered = true;
      }
    }

    if (/\b(memoir|biography|autobiography|novel|fiction|non-?fiction|history|astronomy|children'?s?|kids|picture book|storybook|coloring book|poetry|poems|romance|fantasy|sci-?fi|thriller|mystery|self-?help|cookbook|recipe|business book|christian|spiritual|devotional|horror)\b/i.test(txt) || /\bbook\s+(?:on|about)\s+[a-z]{3,}/i.test(txt) || /\b(?:my|his|her|our)\s+(?:journey|life\s+story|life|story|experiences?|career)\b|\bwrite\s+(?:about\s+)?(?:my|the)\s+(?:journey|story|life)\b/i.test(txt)) {
      state.genreAnswered = true;
    }
    if (/\b(?:(?:already|fully|professionally)\s+)?(?:edited|formatt?ed|typeset|proofread)\b|\b(?:not|un)[\s-]*(?:edited|formatt?ed)\b|\b(?:don'?t|dont)\s+need\s+editing\b|\bneed(?:s)?\s+(?:editing|cover(?:\s+design)?|formatt?ing|typesetting)\b|\bcover\s+(?:design|ready|is\s+ready)\b|\bhave\s+(?:a|my)\s+cover\b|(?:book|manuscript|draft)\s+(?:is\s+)?(?:finished|complete|completed|done|ready)\b|\bfinished\s+(?:writing|drafting)\b|\bready\s+to\s+publish\b/i.test(txt)) {
      state.editingCoverAnswered = true;
    }

    if (/\b(amazon|kdp|ingram\s*spark|barnes|kindle|draft2digital|self[- ]?published|lulu|apple books|google books)\b/i.test(txt)) state.mktBookPlatformAnswered = true;
    if (flags.aiAskedMktPlatform && /\b(physical bookstore|digital marketing|visibility|book sales|boosting.*sales|author brand|both)\b/i.test(txt)) state.mktGoalAnswered = true;
    const parsedBudget = parseMarketingBudgetAmount(txt, flags.aiAskedMktBudget);
    if (parsedBudget !== null) {
      state.mktBudgetAmount = parsedBudget;
      state.mktBudgetAnswered = true;
    } else if (flags.aiAskedMktBudget && /\b(flexible|open|not sure|depends|starter|silver|gold|low|small|tight|modest|high)\b/i.test(txt)) {
      state.mktBudgetAnswered = true;
    }
    if (/\b(target audience|ideal readers?|readers? (?:aged|who)|age\s*\d+|young adults?|ya readers|fans of|readers who enjoy|entrepreneurs|parents)\b/i.test(txt)) state.mktAudienceAnswered = true;
    if ((flags.aiAskedMktGoal || flags.aiAskedMktAudience || flags.aiAskedMktExpand) && /\b(barnes\s*&?\s*noble|apple books|ingram\s*spark|worldwide\s+(?:retail|bookstore|distribution)|expand\s+(?:onto|to)|more\s+(?:retail\s+)?platforms|increase\s+platforms|keep\s+it\s+(?:on|focused))\b/i.test(txt)) {
      state.mktPlatformExpandAnswered = true;
    }
    if (!prev.prevAiWasInactivity && !answeredName && flags.aiAskedEditingCover && !state.editingCoverAnswered && /^(?:yes|yeah|yep|yup|sure|ok|okay|no|nope)[.!?]*$/i.test(txt.trim())) {
      state.editingCoverAnswered = true;
    }

    const isReadinessOnlyReply =
      /\b(?:manuscript|book|draft)\b[\s\S]{0,20}\b(?:ready|finished|complete|completed|done|in progress)\b/i.test(txt) &&
      !/\b(memoir|biography|autobiography|novel|fiction|non-?fiction|history|astronomy|children'?s?|kids|picture book|storybook|coloring book|poetry|poems|romance|fantasy|sci-?fi|thriller|mystery|self-?help|cookbook|recipe|business|christian|spiritual|devotional|horror|amazon|kdp|ingram|barnes|kindle|apple|google|lulu|draft2digital|titled|called|about)\b/i.test(
        txt
      );

    if (isSubstantiveHumanReply(txt, answeredName, declinedContact)) {
      if (flags.aiAskedMktExpand) state.mktPlatformExpandAnswered = true;
      else if (flags.aiAskedMktAudience) state.mktAudienceAnswered = true;
      else if (flags.aiAskedMktBudget) state.mktBudgetAnswered = true;
      else if (flags.aiAskedMktGoal) state.mktGoalAnswered = true;
      else if (flags.aiAskedMktPlatform && !isReadinessOnlyReply) state.mktBookPlatformAnswered = true;

      if (changesSubject(txt)) {
        // A different request ("I need marketing too", "what does it cost") leaves the book question open.
      } else if (flags.aiAskedGoals && !state.goalsAnswered && REACH_ANSWER_REGEX.test(txt)) {
        state.goalsAnswered = true;
      } else if (flags.aiAskedPages && flags.aiAskedEditingCover && !state.isIdeaOrNotStarted) {
        state.pagesAnswered = true;
        state.editingCoverAnswered = true;
      } else if (flags.aiAskedEditingCover) {
        state.editingCoverAnswered = true;
      } else if (flags.aiAskedFormat) {
        state.manuscriptFormatAnswered = true;
      } else if (flags.aiAskedPages) {
        state.pagesAnswered = true;
      } else if (flags.aiAskedGenre && !isReadinessOnlyReply) {
        state.genreAnswered = true;
      }
    }
  }

  if (currentAiBlock.length > 0) aiTurnBlocks.push(currentAiBlock.join('\n'));
  state.goalsAskedByAI = flags.aiAskedGoals;
  return state;
}
