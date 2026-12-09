import { LIVE_CHAT_ADVISOR } from '@/lib/liveChatAdvisorConfig';

export type CallScenario =
  | 'dropped_redial'
  | 'signup_with_chat'
  | 'signup_form_only'
  | 'live_chat'
  | 'smm_chat'
  | 'crm_direct';

export type LeadOriginType =
  | 'website_signup_form_only'
  | 'website_signup_with_chat'
  | 'website_live_chat'
  | 'smm_chat'
  | 'crm_direct';

const PLACEHOLDER_FIRST_NAMES = new Set([
  'author',
  'inbound caller',
  'unknown',
  'visitor',
  'there',
  'n/a',
  'none',
]);

const PLACEHOLDER_TOPICS = new Set([
  'book project',
  'unknown',
  'not specified',
  'not provided',
  'n/a',
  'none',
  'general',
  'publishing',
  'publishing services',
  'your book project',
  'custom illustration and publishing services',
]);

/**
 * Returns true when a lead originated from the Website Sign Up / Contact form.
 */
export function isSignupLead(lead?: any | null): boolean {
  if (!lead) return false;
  const leadSource = String(lead.leadSource || '').trim().toLowerCase();
  const source = String(lead.source || '').trim().toLowerCase();
  return (
    leadSource === 'signup_form' ||
    /website\s*sign\s*up/i.test(source) ||
    Boolean(lead.signupMetadata?.formName || lead.signupMetadata?.message)
  );
}

/**
 * Returns true when a lead explicitly belongs to Social Media (Facebook Messenger / Instagram).
 */
export function isExplicitSmmLead(lead?: any | null, chatLog?: any | null): boolean {
  if (chatLog?.platform === 'messenger' || chatLog?.platform === 'instagram') return true;
  if (chatLog?.chatType === 'SMM') return true;
  const src = `${lead?.leadSource || ''} ${lead?.source || ''}`.toLowerCase();
  return /\b(smm|messenger|facebook|instagram|fb_ad|ig_ad)\b/i.test(src);
}

/**
 * Determines whether a lead/call should use the Website/Live Channel (Alex + Website rates).
 * Website Sign Up leads and manual CRM leads (without explicit SMM origin) route to Alex.
 */
export function isWebsiteLiveLead(params: {
  lead?: any | null;
  chatLog?: any | null;
  channel?: 'live' | 'smm' | string;
}): boolean {
  const { lead, chatLog, channel } = params;
  if (channel === 'live') return true;
  if (channel === 'smm') return false;
  if (chatLog?.chatType === 'Live' || chatLog?.platform === 'web') return true;
  if (isSignupLead(lead)) return true;
  if (isExplicitSmmLead(lead, chatLog)) return false;

  const src = `${lead?.leadSource || ''} ${lead?.source || ''}`.toLowerCase();
  if (/live chat|ppc|website|direct|manual|crm/i.test(src)) return true;

  // Default for manually created leads with no explicit SMM source: route to Website/Alex
  if (lead && !src.trim()) return true;

  return false;
}

const HONORIFIC_PREFIX_RE = /^(?:mr|mrs|ms|miss|dr|prof)\.?$/i;

/**
 * Returns a clean first name for conversational greetings, or null if missing/placeholder.
 */
export function extractCleanFirstName(rawName?: string | null): string | null {
  const cleaned = String(rawName || '').trim();
  if (!cleaned) return null;
  const tokens = cleaned.split(/\s+/).filter(Boolean);
  const firstToken = tokens[0] || '';
  if (!firstToken || PLACEHOLDER_FIRST_NAMES.has(cleaned.toLowerCase()) || PLACEHOLDER_FIRST_NAMES.has(firstToken.toLowerCase())) {
    return null;
  }
  if (HONORIFIC_PREFIX_RE.test(firstToken)) {
    return tokens.length >= 2 ? `${firstToken} ${tokens[1]}` : null;
  }
  return firstToken;
}

/**
 * Returns a clean, speakable book topic if the lead actually provided one, or null if blank/placeholder.
 */
export function extractSpeakableTopic(rawTopic?: string | null): string | null {
  const cleaned = String(rawTopic || '').replace(/\s+/g, ' ').trim();
  if (!cleaned || cleaned.length < 3) return null;
  if (PLACEHOLDER_TOPICS.has(cleaned.toLowerCase())) return null;
  // Keep greeting concise if someone pasted a long paragraph into bookTopic
  if (cleaned.length > 70) return null;
  return cleaned;
}

/**
 * Detects whether a lead has real conversational chat turns (excluding system/auto-call markers).
 */
export function hasRealChatMessages(chatLog?: any | null): boolean {
  if (!chatLog || !Array.isArray(chatLog.messages)) return false;
  return chatLog.messages.some((m: any) => {
    if (!m || m.role === 'system') return false;
    const text = String(m.content || m.text || '').trim();
    if (!text) return false;
    if (text.startsWith('📞 Automated Outbound Call') || text.startsWith('[SYSTEM_EVENT')) return false;
    return true;
  });
}

/**
 * Classifies a lead call into its exact conversational scenario so first message & context match reality.
 */
export function detectCallScenario(params: {
  lead?: any | null;
  chatLog?: any | null;
  isLiveChannel: boolean;
}): CallScenario {
  const { lead, chatLog, isLiveChannel } = params;

  const wasDropped =
    lead?.lastCallOutcome === 'accidental_drop' ||
    lead?.followUpStatus === 'manual_redial_recommended' ||
    lead?.status === 'dropped_needs_review';

  if (wasDropped) {
    return 'dropped_redial';
  }

  const hasChat = hasRealChatMessages(chatLog);
  const signup = isSignupLead(lead);

  if (signup) {
    return hasChat ? 'signup_with_chat' : 'signup_form_only';
  }

  if (hasChat) {
    return isLiveChannel ? 'live_chat' : 'smm_chat';
  }

  return isLiveChannel ? 'crm_direct' : 'smm_chat';
}

/**
 * Builds a structured context summary from whatever fields are actually available on the lead.
 * Never fabricates missing fields or fake chat transcripts.
 */
export function buildAvailableLeadContextBlock(lead?: any | null): string {
  if (!lead) return '';

  const lines: string[] = [];
  const signupMeta = lead.signupMetadata || {};
  const signup = isSignupLead(lead);

  if (signup) {
    lines.push(`Lead Origin: Website Sign Up Form${signupMeta.formName ? ` (${signupMeta.formName})` : ''}`);
  } else if (lead.source || lead.leadSource) {
    lines.push(`Lead Origin: ${lead.source || lead.leadSource}`);
  }

  if (signupMeta.pageUrl) {
    lines.push(`Submitted Page: ${signupMeta.pageUrl}`);
  }

  const topic = extractSpeakableTopic(lead.bookTopic);
  if (topic) {
    lines.push(`Book Topic / Interest: ${topic}`);
  }

  if (lead.writingStage && !/^(not specified|unknown|in progress)$/i.test(String(lead.writingStage).trim())) {
    lines.push(`Writing Stage: ${String(lead.writingStage).replace(/_/g, ' ')}`);
  }

  if (lead.company) {
    lines.push(`Company / Organization: ${lead.company}`);
  }

  const formMessage = String(signupMeta.message || '').trim();
  if (formMessage) {
    lines.push(`Website Form Message: "${formMessage}"`);
  }

  const rawContext = String(lead.context || '').trim();
  if (
    rawContext &&
    rawContext !== formMessage &&
    rawContext !== 'Submitted inquiry via Website Sign Up form.' &&
    !/^===\s*(CALL OBJECTIVE|FULL CHAT TRANSCRIPT)/i.test(rawContext)
  ) {
    lines.push(`Lead Notes / Context: ${rawContext}`);
  }

  return lines.join('\n');
}

export interface ScenarioCallCopy {
  scenario: CallScenario;
  leadOriginType: LeadOriginType;
  hasPriorChat: 'true' | 'false';
  openingGreeting: string;
  noChatTranscriptPlaceholder: string;
  chatSummaryFallback: string;
  objectiveNote: string;
  lastCompletedStage: string;
  recentCallsContext: string;
  signupFormMessage: string;
  signupFormName: string;
}

/**
 * Builds scenario-accurate first message, summary, transcript fallback, and origin metadata
 * using whatever information is available on the lead (never mentioning "chat" for form-only/direct leads).
 */
export function buildScenarioCallCopy(params: {
  scenario: CallScenario;
  lead?: any | null;
  firstName?: string | null;
  advisorName?: string | null;
  bookTopic?: string | null;
  writingStage?: string | null;
  hasPriorChat?: boolean;
}): ScenarioCallCopy {
  const { scenario, lead } = params;
  const advisor = (params.advisorName || LIVE_CHAT_ADVISOR.name).trim() || LIVE_CHAT_ADVISOR.name;
  const rawLeadFullName = `${lead?.firstName || ''} ${lead?.lastName || ''}`.trim();
  const cleanFirst =
    extractCleanFirstName(params.firstName) ||
    extractCleanFirstName(lead?.firstName) ||
    extractCleanFirstName(rawLeadFullName);
  const greetingAddr = cleanFirst ? `Hi ${cleanFirst}` : 'Hi there';

  const speakableTopic = extractSpeakableTopic(params.bookTopic || lead?.bookTopic);
  const signupFormMessage = String(lead?.signupMetadata?.message || '').trim();
  const signupFormName = String(lead?.signupMetadata?.formName || '').trim();
  const availableBlock = buildAvailableLeadContextBlock(lead);
  const hasPriorChatBool =
    typeof params.hasPriorChat === 'boolean'
      ? params.hasPriorChat
      : scenario === 'signup_with_chat' || scenario === 'live_chat' || scenario === 'smm_chat';

  if (scenario === 'dropped_redial') {
    const openingGreeting = cleanFirst
      ? `Hi ${cleanFirst}, it's ${advisor} from Marketing and Publishing House — it sounded like our line got cut off earlier. Did I catch you at an okay moment?`
      : `Hi there, it's ${advisor} from Marketing and Publishing House — it sounded like our line got cut off earlier. Can you hear me okay?`;

    return {
      scenario,
      leadOriginType: isSignupLead(lead)
        ? hasPriorChatBool
          ? 'website_signup_with_chat'
          : 'website_signup_form_only'
        : hasPriorChatBool
          ? 'website_live_chat'
          : 'crm_direct',
      hasPriorChat: hasPriorChatBool ? 'true' : 'false',
      openingGreeting,
      noChatTranscriptPlaceholder:
        'No prior live chat conversation. This is a redial after an earlier dropped call.',
      chatSummaryFallback: availableBlock || 'Redialing author after earlier call disconnected.',
      objectiveNote: 'Redialing author after earlier call dropped.',
      lastCompletedStage: 'dropped_call_redial',
      recentCallsContext: 'Redial immediately following an earlier dropped call.',
      signupFormMessage,
      signupFormName,
    };
  }

  if (scenario === 'signup_form_only') {
    const openingGreeting = speakableTopic
      ? `${greetingAddr}, this is ${advisor} calling from Marketing and Publishing House. I saw your inquiry on our website regarding ${speakableTopic} — I wanted to reach out personally and see how I can help with your book. Do you have a quick moment?`
      : `${greetingAddr}, this is ${advisor} calling from Marketing and Publishing House. I saw you just reached out through our website — I wanted to connect personally and hear a bit about your book project. Do you have a quick moment?`;

    const summaryDetail = signupFormMessage
      ? `Form message: "${signupFormMessage.slice(0, 300)}"`
      : speakableTopic
        ? `Book topic: ${speakableTopic}`
        : 'Submitted contact details on website form.';

    return {
      scenario,
      leadOriginType: 'website_signup_form_only',
      hasPriorChat: 'false',
      openingGreeting,
      noChatTranscriptPlaceholder: signupFormMessage
        ? `No prior live chat conversation. Author submitted the website signup form directly (${signupFormName || 'Website Sign Up Form'}). Form message: "${signupFormMessage}"`
        : `No prior live chat conversation. Author submitted the website signup form directly (${signupFormName || 'Website Sign Up Form'}).`,
      chatSummaryFallback: `Website signup form inquiry (no prior live chat). ${summaryDetail}`,
      objectiveNote: availableBlock
        ? `Outbound follow-up for Website Sign Up form submission (NO prior live chat).\n${availableBlock}`
        : 'Outbound follow-up for Website Sign Up form submission (NO prior live chat).',
      lastCompletedStage: 'website_form_submitted',
      recentCallsContext: 'Initial outbound call following a website sign-up/contact form submission (no prior chat).',
      signupFormMessage,
      signupFormName,
    };
  }

  if (scenario === 'signup_with_chat') {
    const topicPhrase = speakableTopic ? ` about ${speakableTopic}` : '';
    const openingGreeting = `${greetingAddr}, this is ${advisor} from Marketing and Publishing House following up on our website chat and the inquiry you submitted${topicPhrase}. How are you doing today?`;

    return {
      scenario,
      leadOriginType: 'website_signup_with_chat',
      hasPriorChat: 'true',
      openingGreeting,
      noChatTranscriptPlaceholder: 'Prior website chat linked with signup form submission.',
      chatSummaryFallback: `Author both chatted online with ${advisor} and submitted the website signup form${topicPhrase}.`,
      objectiveNote: availableBlock
        ? `Author has BOTH prior website chat history AND a Website Sign Up form submission.\n${availableBlock}`
        : 'Author has BOTH prior website chat history AND a Website Sign Up form submission.',
      lastCompletedStage: 'chat_and_signup_form',
      recentCallsContext: 'Outbound call following both a website live chat session and a website sign-up form submission.',
      signupFormMessage,
      signupFormName,
    };
  }

  if (scenario === 'crm_direct') {
    const topicPhrase = speakableTopic ? ` regarding ${speakableTopic}` : '';
    const openingGreeting = `${greetingAddr}, this is ${advisor} calling from Marketing and Publishing House${topicPhrase}. Did I catch you at a good time?`;

    return {
      scenario,
      leadOriginType: 'crm_direct',
      hasPriorChat: 'false',
      openingGreeting,
      noChatTranscriptPlaceholder:
        'No prior live chat conversation. Lead was added directly in the CRM.',
      chatSummaryFallback: availableBlock || 'Direct CRM lead outreach (no prior live chat).',
      objectiveNote: availableBlock
        ? `Direct CRM outbound call (NO prior live chat).\n${availableBlock}`
        : 'Direct CRM outbound call (NO prior live chat).',
      lastCompletedStage: 'crm_lead_created',
      recentCallsContext: 'Initial outbound call to a directly entered CRM lead (no prior chat).',
      signupFormMessage,
      signupFormName,
    };
  }

  // live_chat or smm_chat (with real chat history)
  const openingGreeting = `${greetingAddr}! It's ${advisor} from Marketing and Publishing House calling you back just like we discussed in the chat! How are you doing today?`;

  return {
    scenario,
    leadOriginType: scenario === 'live_chat' ? 'website_live_chat' : 'smm_chat',
    hasPriorChat: 'true',
    openingGreeting,
    noChatTranscriptPlaceholder: 'No prior chat log recorded.',
    chatSummaryFallback: `Author chatted with ${advisor} online${speakableTopic ? ` about ${speakableTopic}` : ''}.`,
    objectiveNote: `Author requested call via ${scenario === 'live_chat' ? 'website live chat' : 'social media chat'}${speakableTopic ? ` regarding ${speakableTopic}` : ''}.`,
    lastCompletedStage: 'chat_handoff',
    recentCallsContext:
      scenario === 'live_chat'
        ? 'Initial outbound follow-up immediately from website live chat session.'
        : 'Initial outbound follow-up from social media messenger chat session.',
    signupFormMessage,
    signupFormName,
  };
}
