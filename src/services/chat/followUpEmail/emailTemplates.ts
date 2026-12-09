import { LeadEmailScenario } from '@/models/Lead';
import {
  CONSTANT_ADVISOR_NAME,
  CONSTANT_ADVISOR_PHONE,
  CONSTANT_ADVISOR_TITLE,
} from './advisorConfig';
import type { LeadCallAndReachabilityState } from './reachabilityState';

export type PlansScope = 'all' | 'kickstarter' | 'nationwide' | 'global';

export function buildPlansAndRoadmapSection(params: {
  includePrices: boolean;
  selectedPlan: PlansScope;
  isLiveChannel: boolean;
}): string {
  const prices = params.isLiveChannel
    ? { kickstarter: '$699', nationwide: '$999', global: '$1,799' }
    : { kickstarter: '$199', nationwide: '$399', global: '$599' };

  const roadmapBlock = `6-STEP PUBLISHING ROADMAP:
Step 1 — Select Plan & Order: Choose your preferred publishing plan to lock in your production slot.
Step 2 — Submit Manuscript: Share your manuscript (or draft/notes) with our dedicated project team.
Step 3 — Editing & Typesetting: Full professional editing, international-standard formatting, and typesetting.
Step 4 — Custom Cover Design: Bespoke front, spine, and back cover design tailored to your book's genre.
Step 5 — Proofreading & Unlimited Revisions: Final quality assurance and unlimited revisions until you're 100% happy.
Step 6 — Global Publishing & 100% Royalties: Official launch and worldwide distribution while you retain 100% of your rights and royalties.`;

  const kickstarterBlock = `1. KICKSTARTER PUBLISHING PLAN${params.includePrices ? ` (${prices.kickstarter})` : ''}
- Professional Editing & Proofreading + Final Revision
- International-Standard Formatting & Typesetting (eBook, Paperback & Hardcover)
- Custom Cover Design (Front, Spine & Back) + Author & Book Profile
- ISBN & Barcode + Print-on-Demand + Unlimited Revisions
- Published on 5 Major Platforms: Amazon Kindle, IngramSpark, Barnes & Noble, Kobo & Walmart
- Dedicated Project Manager & 100% Author Royalties`;

  const nationwideBlock = `2. NATIONWIDE PUBLISHING PLAN${params.includePrices ? ` (${prices.nationwide}) — Most Popular` : ''}
- Everything in Kickstarter + Premium ISBN & Barcode
- Full Multi-Format Production: eBook, Paperback & Hardcover
- Expert Manuscript Feedback + Unlimited Revisions
- Custom Cover Design (Front, Spine & Back) + Author & Book Profile
- Wide Retail Distribution: Amazon Kindle, IngramSpark, Barnes & Noble, Kobo & Walmart
- Dedicated Project Manager & 100% Author Royalties`;

  const globalBlock = `3. GLOBAL PUBLISHING PLAN${params.includePrices ? ` (${prices.global})` : ''}
- Full Editing, Typesetting (eBook, Paperback & Hardcover) & Final Proofreading
- Custom Cover Design + Author Central Branding Page & Book Summary Optimization
- Keyword Enhancement, Book Categorization & SEO Optimization
- Published on 10 Worldwide Platforms: Amazon, Barnes & Noble, IngramSpark, Google Books, Apple Books, Books Express, Kobo, Draft2Digital, Chapters Indigo & Walmart
- Dedicated Project Manager, Print-on-Demand & 100% Author Royalties`;

  const selectedPlans =
    params.selectedPlan === 'kickstarter'
      ? kickstarterBlock
      : params.selectedPlan === 'nationwide'
        ? nationwideBlock
        : params.selectedPlan === 'global'
          ? globalBlock
          : `${kickstarterBlock}\n\n${nationwideBlock}\n\n${globalBlock}`;

  const pricingFooter = params.includePrices
    ? ''
    : '\n\n(Pricing intentionally omitted — happy to walk you through tailored options on a quick call or reply anytime.)';

  return `${roadmapBlock}\n\nPUBLISHING PLANS & DELIVERABLES:\n${selectedPlans}${pricingFooter}`;
}

export function buildDeterministicLeadContextEmail(params: {
  authorName: string;
  bookTopic?: string;
  writingStage?: string;
  scenario: LeadEmailScenario;
  isCallScheduled: boolean;
  scheduledTimeText?: string;
  resolvedAdvisorEmail: string;
  resolvedAdvisorPhone: string;
  resolvedAdvisorName?: string;
  customInstruction?: string;
  includePrices?: boolean;
  selectedPlan?: PlansScope;
  isLiveChannel?: boolean;
}): { subject: string; body: string } {
  const advisorName = (params.resolvedAdvisorName || CONSTANT_ADVISOR_NAME).trim() || 'Alex';
  const advisorPhone = params.resolvedAdvisorPhone || CONSTANT_ADVISOR_PHONE;
  const firstName =
    params.authorName && params.authorName !== 'Author'
      ? params.authorName.split(' ')[0]
      : 'there';
  const bookRef = params.bookTopic ? `your book project (${params.bookTopic})` : 'your book project';
  const stageLine = params.writingStage
    ? ` and your current stage (${params.writingStage.replace(/_/g, ' ')})`
    : '';

  let callLine = '';
  let subject = `Following up on ${params.bookTopic || 'your book project'} – Marketing & Publishing House`;

  if (params.scenario === 'plans_roadmap') {
    const includePrices = params.includePrices !== false;
    const planLabel =
      params.selectedPlan && params.selectedPlan !== 'all'
        ? `${params.selectedPlan.charAt(0).toUpperCase() + params.selectedPlan.slice(1)} Publishing Plan`
        : 'Publishing Plans';
    subject = `Your 6-Step Publishing Roadmap & ${planLabel} (${params.bookTopic || 'Your Book'}) – MPH`;
    const scheduleSentence =
      params.isCallScheduled && params.scheduledTimeText
        ? `As a reminder, your consultation call is scheduled for ${params.scheduledTimeText}.`
        : `Whenever you are ready, reply with a convenient time if you'd like to hop on a quick call to go over these steps together.`;
    const roadmapText = buildPlansAndRoadmapSection({
      includePrices,
      selectedPlan: params.selectedPlan || 'all',
      isLiveChannel: params.isLiveChannel !== false,
    });
    callLine = `As promised, here is your complete 6-step publishing roadmap along with our ${planLabel.toLowerCase()} details for ${bookRef}.\n\n${roadmapText}\n\n${scheduleSentence}`;
  } else if (
    (params.scenario === 'call_scheduled' ||
      (params.isCallScheduled && params.scenario !== 'unreachable_phone')) &&
    params.isCallScheduled
  ) {
    subject = `Confirmed: Your Publishing Consultation Call (${params.bookTopic || 'Your Book'}) – MPH`;
    callLine = params.scheduledTimeText
      ? `Your follow-up consultation call IS currently scheduled for ${params.scheduledTimeText}. If that time changes or you prefer an earlier adjustment, feel free to reply here or call me directly.`
      : `Your follow-up consultation call IS currently scheduled with our team, and I look forward to connecting with you soon.`;
  } else if (params.scenario === 'call_scheduled' && !params.isCallScheduled) {
    subject = `Let's Pick a New Time for Your Consultation Call (${params.bookTopic || 'Your Book'}) – MPH`;
    callLine = `I wanted to check in and find a fresh day and time that works best for you to connect about ${bookRef}. Simply reply with a convenient time (and your timezone) or give me a call directly whenever you have a quiet moment.`;
  } else if (params.scenario === 'unreachable_phone') {
    subject = `Tried reaching you by phone regarding ${params.bookTopic || 'your book'} – ${advisorName} at MPH`;
    callLine =
      params.isCallScheduled && params.scheduledTimeText
        ? `We tried reaching you by phone earlier regarding ${bookRef}, and note that mobile carrier spam filters can sometimes block business lines. Your next follow-up call IS scheduled for ${params.scheduledTimeText} — please save my direct number ${advisorPhone} so the call rings straight through, or feel free to call/email me directly.`
        : `We tried reaching you by phone earlier regarding ${bookRef}, and noticed we weren't able to get through (carrier spam filters or voicemail can sometimes screen new business numbers). Right now, a new call is NOT scheduled on our calendar yet — please reply with a convenient time or save my direct number ${advisorPhone} so you can reach me whenever works best for you.`;
  } else if (params.scenario === 'general') {
    subject = `Following up regarding ${params.bookTopic || 'your publishing journey'} – Marketing & Publishing House`;
    callLine =
      params.isCallScheduled && params.scheduledTimeText
        ? `As a quick note, your consultation call is currently scheduled for ${params.scheduledTimeText}.`
        : `Right now, a call is not yet scheduled on our calendar — just let me know a good date and time if you would like me to call you, or we can continue right here via email.`;
  } else {
    subject = `Following up on ${params.bookTopic || 'your book project'} (Next Steps) – Marketing & Publishing House`;
    callLine = `At the moment, a phone call is NOT scheduled on our calendar yet. Whenever you are ready, simply reply to this email with a day and time (and timezone) that works best for you, or call me directly so I can walk you through the best publishing options for your book.`;
  }

  const extraNote = params.customInstruction?.trim() ? `\n\n${params.customInstruction.trim()}` : '';

  const body = `Hi ${firstName},

This is ${advisorName}, ${CONSTANT_ADVISOR_TITLE} assigned to your book at Marketing and Publishing House LLC.

Thank you for sharing details with us about ${bookRef}${stageLine}.

${callLine}${extraNote}

Looking forward to helping bring your book to life!`;

  return { subject, body };
}

export function buildChatFollowUpPrompt(params: {
  advisorName: string;
  advisorPhone: string;
  advisorEmail: string;
  authorName: string;
  authorEmail: string;
  transcriptText: string;
  currentDateTimeEst: string;
}): string {
  return `You are ${params.advisorName}, ${CONSTANT_ADVISOR_TITLE} at Marketing and Publishing House LLC (MPH).
Write ONLY the greeting and personalized body paragraphs of a warm, professional follow-up email to an author who chatted with you on our website.

CURRENT DATE & TIME: ${params.currentDateTimeEst}

Here is the conversation transcript:
---
${params.transcriptText}
---

Author Name: ${params.authorName}
Author Email: ${params.authorEmail}
Consultant Direct Phone (injected automatically by email template): ${params.advisorPhone}
Consultant Direct Email (injected automatically by email template): ${params.advisorEmail}

Key Guidelines:
1. Tone: Warm, respectful, authentic, and consultant-level professional.
2. Acknowledge what they specifically discussed in the chat (book topic, series, word count, or if they had to leave for an event / dinner).
3. Invite them to reply or let you know a convenient time to connect by phone or email so you can guide them on the best publishing options for their book.
4. DATE AWARENESS RULE: Today is ${params.currentDateTimeEst}. NEVER confirm, offer, or remind about any date or time mentioned in the transcript that is already in the past relative to today — if an earlier suggested day/time has already passed, invite them to pick a new upcoming day and time instead.
5. STRICT TEMPLATE RULE: Write ONLY the greeting (e.g., "Hi ${params.authorName !== 'Author' ? params.authorName : 'there'},") and the body paragraphs, ending with a warm closing sentence (e.g., "Looking forward to hearing from you!"). Do NOT include any sign-off ("Best regards", "Warm regards", "Sincerely"), advisor name/title block, company name, or Direct Phone / Direct Email contact footer inside "body" — our email template renders all signature & contact variables automatically below your message.
6. Do NOT sound aggressive or salesy.

Output your response strictly in valid JSON format with this exact structure:
{
  "subject": "Clear, engaging email subject line (e.g. 'Following up on your [Topic] book – Marketing & Publishing House')",
  "body": "Greeting and personalized body paragraphs ONLY (no sign-off or signature footer)"
}
Output ONLY the JSON object, without markdown ticks.`;
}

export function buildLeadContextEmailPrompt(params: {
  advisorName: string;
  advisorPhone: string;
  advisorEmail: string;
  authorName: string;
  extractedEmail: string;
  lead: any;
  latestCall: any;
  state: LeadCallAndReachabilityState;
  resolvedScenario: LeadEmailScenario;
  includePrices: boolean;
  selectedPlan: PlansScope;
  isLiveChannel: boolean;
  customInstruction?: string;
  transcriptText: string;
  voiceTranscriptText: string;
  humanNotesText: string;
  agentNotesText: string;
  currentDateTimeEst: string;
}): string {
  const { state, resolvedScenario, lead, latestCall, currentDateTimeEst } = params;

  const scheduleDirective = state.isCallScheduled
    ? `CALL SCHEDULE STATUS: A follow-up call IS CURRENTLY SCHEDULED in the future (${state.scheduledTimeText || 'requested callback'}). Explicitly confirm this upcoming scheduled call status and time clearly in the email.`
    : state.isScheduledCallPast
      ? `CALL SCHEDULE STATUS: NO UPCOMING CALL IS SCHEDULED. The previously scheduled call slot (${state.pastScheduledTimeText}) HAS ALREADY PASSED (today is ${currentDateTimeEst}). CRITICAL RULE: NEVER confirm, remind, or speak as if ${state.pastScheduledTimeText} is still upcoming! Do NOT tell the author "we have our call scheduled for ${state.pastScheduledTimeText}". Instead, warmly invite them to pick a new upcoming day and time (or continue via email).`
      : `CALL SCHEDULE STATUS: NO call is currently scheduled on the calendar yet. Explicitly make it clear that no call is scheduled yet and invite them to reply with a convenient upcoming time/number (or email back directly).`;

  const plansAndRoadmapBlock =
    resolvedScenario === 'plans_roadmap'
      ? buildPlansAndRoadmapSection({
          includePrices: params.includePrices,
          selectedPlan: params.selectedPlan,
          isLiveChannel: params.isLiveChannel,
        })
      : '';

  const scenarioDirective =
    resolvedScenario === 'plans_roadmap'
      ? `SCENARIO FOCUS (PLANS & 6-STEP ROADMAP): Share a clear, well-formatted email laying out BOTH the 6-Step Publishing Roadmap AND the detailed Publishing Plans below, personalized to the author's book topic/stage.
${params.includePrices ? 'PRICING MODE: INCLUDE PRICES — clearly include the exact dollar prices listed below.' : 'PRICING MODE: WITHOUT PRICES — STRICTLY DO NOT include ANY dollar amounts or prices ($699, $999, $1,799, $199, $399, $599, etc.). Present ONLY the roadmap steps and plan deliverables/platforms, noting that pricing is tailored to their manuscript scope.'}
STRICT RULE: Do NOT mention missed calls, cut-off calls, or voicemail.
REFERENCE PLANS & ROADMAP DETAILS TO INCLUDE ACCURATELY:\n${plansAndRoadmapBlock}`
      : resolvedScenario === 'unreachable_phone'
        ? `SCENARIO FOCUS (UNREACHABLE BY PHONE): We tried reaching the author by phone (${lead.phoneNumber || 'their number'}) and couldn't get through (voicemail, spam protection screening, or dropped line). Warmly explain that we tried calling about their book project, mention that carrier spam filters sometimes block business numbers, tell them whether an upcoming follow-up call is scheduled or not (${state.isCallScheduled ? `scheduled for ${state.scheduledTimeText}` : 'no upcoming call is scheduled yet'}), and ask for the best upcoming way/time to connect or let them reply by email.`
        : resolvedScenario === 'call_scheduled'
          ? state.isCallScheduled
            ? `SCENARIO FOCUS (SCHEDULED CALL REMINDER / CONFIRMATION): Write a warm, upbeat reminder/confirmation email for their upcoming scheduled consultation call (${state.scheduledTimeText || 'upcoming callback'}). Recap their book project details accurately and share your direct number & email in case they need to adjust anything. STRICT RULE: Do NOT say the call was cut off, dropped, or went to voicemail.`
            : `SCENARIO FOCUS (RESCHEDULE / PICK A NEW CALL TIME): No upcoming call is currently scheduled because any earlier slot (${state.pastScheduledTimeText || 'previous slot'}) has already passed as of today (${currentDateTimeEst}). Write a warm, upbeat email recapping their book project and inviting them to pick a new upcoming day and time for their consultation call. STRICT RULE: NEVER confirm or remind about any past date/time.`
          : resolvedScenario === 'general'
            ? `SCENARIO FOCUS (GENERAL FOLLOW-UP): Write a warm, helpful general publishing follow-up email based on their full context (book topic, stage, chat & prior voice calls), clearly noting current call status (${state.isCallScheduled ? `upcoming call scheduled for ${state.scheduledTimeText}` : 'no upcoming call is currently scheduled—invite them to reply with a good new day/time or continue via email'}). STRICT RULE: Do NOT mention cut-off calls, dropped lines, or voicemail, and NEVER confirm or remind about any past date/time.`
            : `SCENARIO FOCUS (CALL NOT SCHEDULED YET): Follow up warmly on their book project details and chat, explicitly state that no upcoming phone call is currently scheduled yet, and invite them to reply with a good new day/time or reach out directly. STRICT RULE: Do NOT mention cut-off calls or voicemail.`;

  const customDirective = params.customInstruction?.trim()
    ? `\nTEAM CUSTOM INSTRUCTION (MUST FOLLOW): ${params.customInstruction.trim()}\n`
    : '';

  return `You are ${params.advisorName}, ${CONSTANT_ADVISOR_TITLE} at Marketing & Publishing House LLC (MPH).
Write a personalized, accurate, warm follow-up email based strictly on the author's real CRM context below (combining their chat conversation AND voice call conversation).

CURRENT DATE & TIME: ${currentDateTimeEst}

AUTHOR DETAILS:
- Name: ${params.authorName}
- Email: ${params.extractedEmail || 'Not yet saved'}
- Phone: ${lead.phoneNumber || 'N/A'}
- Book Topic / Genre: ${lead.bookTopic || 'Not specified'}
- Writing Stage: ${lead.writingStage || 'Not specified'}

${scheduleDirective}
${scenarioDirective}
${customDirective}
LEAD CONTEXT & CALL SUMMARY:
${lead.context || 'No extra lead context.'}

LAST CALL SUMMARY (${latestCall?.callOutcome || lead.lastCallOutcome || 'none'}):
${latestCall?.callSummary || lead.lastCallSummary || 'No prior completed voice call summary.'}

LAST CALL ERROR / TELEPHONY REASON:
${latestCall?.callErrorReason || lead.callErrorReason || 'None'}

RECENT VOICE CALL TRANSCRIPT:
${params.voiceTranscriptText}

HUMAN TEAM NOTES:
${params.humanNotesText}

AGENT INSTRUCTIONS / NOTES:
${params.agentNotesText}

RECENT CHAT TRANSCRIPT EXCERPT:
${params.transcriptText}

ADVISOR TEMPLATE VARIABLES (automatically injected below your body by the email template — DO NOT write them again):
- Name: ${params.advisorName}
- Title: ${CONSTANT_ADVISOR_TITLE}
- Company: Marketing & Publishing House LLC (MPH)
- Direct Phone: ${params.advisorPhone}
- Direct Email: ${params.advisorEmail}

GUIDELINES:
1. Reference the exact book titles, topics, stage, commitments, or questions discussed across BOTH the chat AND the voice call transcript above — NEVER invent fake book details.
2. DATE AWARENESS RULE (CRITICAL): Today is ${currentDateTimeEst}. NEVER confirm, offer, or remind about ANY date or time that has already passed relative to today (even if an older date appears in the lead context, notes, or transcripts). If a previously scheduled call date has already passed, treat it as passed and invite the author to choose a fresh upcoming day and time instead.
3. Explicitly reflect the real upcoming call-schedule status (${state.isCallScheduled ? 'an upcoming call IS scheduled' : 'NO upcoming call is scheduled yet'}).
4. STRICT TEMPLATE RULE: Generate ONLY the greeting (e.g., "Hi ${params.authorName !== 'Author' ? params.authorName.split(' ')[0] : 'there'},") and the contextual body paragraphs, ending with a warm closing sentence (such as "Please let me know what works best for you, or feel free to reach out to me directly."). Do NOT include any sign-off ("Best regards", "Warm regards", "Sincerely"), signature block, advisor name/title, company name, Direct Phone, or Direct Email block inside "body" — our email template automatically renders those variables in the branded signature & footer below your message.
5. If mentioning any contact detail inline in prose, use ONLY ${params.advisorEmail} and ${params.advisorPhone}.
6. Keep the tone helpful, clear, and non-pushy.

Output ONLY valid JSON with no markdown code fences:
{
  "subject": "Specific, clear email subject line",
  "body": "Greeting and contextual email body paragraphs ONLY (strictly no sign-off or signature footer)"
}`;
}
