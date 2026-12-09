import fs from 'fs';
import path from 'path';
import connectDB from '@/lib/mongodb';
import ChatLogModel, { IChatLog, IChatMessage } from '@/models/ChatLog';
import LeadModel from '@/models/Lead';
import { newLiveChatGraph, extractAuthorNameFromTurns } from './graph';
import { HumanMessage, AIMessage, SystemMessage, BaseMessage } from '@langchain/core/messages';
import { activeNewLiveChatSessionStore, type NewLiveChatSessionStore } from './contextStore';
import { buildFlowTraceEntry, FLOW_TRACE_MAX_ENTRIES, logFlowTrace } from './flowTrace';
import { isRedundantFarewell } from '@/lib/farewellGuard';
import { buildLeadConversationContext, formatAgentNotesBlock } from '@/lib/leadContextBuilder';
import { evaluateLiveChatGuardrails, sanitizeTechnicalJargon } from './guardrails';
import { isSupersededByNewerMessage, pushMergedVisitorTurn } from './turnMerging';
import { asksForVisitorContact } from './graph/replyGuards/leavingAsk';
import { softenStockAcknowledgement } from './graph/stateBlock/wordingRules';
import { extractAuthorNameFromMessages, isPlaceholderName } from '@/lib/authorName';
import type { ChatAgentOptions, ChatAgentResponse } from '@/types/agent';
import { getBrand, toBrandKey, type BrandKey } from '@/lib/brands';
import { brandAdvisorName } from '@/lib/brands/advisor';
import { getSessionWordingFor } from './sessionBrand';

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export { newLiveChatGraph } from './graph';
export * from './tools';
export * from './prompts';
export * from './guardrails';

export interface NewLiveChatDelayConfig {
  delayEnabled?: boolean;
  delaySeconds?: number;
  typingSpeedCps?: number;
  bubbleDelaySeconds?: number;
  preTypingDelaySeconds?: number;
}

export type NewLiveChatAgentOptions = ChatAgentOptions & {
  channel?: 'live';
  clientIp?: string;
  turnStartedAtMs?: number;
  delayConfig?: NewLiveChatDelayConfig;
  /** Brand of the request; used only when this turn creates the ChatLog (stored brand wins). */
  brand?: BrandKey;
};

export type NewLiveChatAgentResponse = ChatAgentResponse & {
  channel: 'live';
  callTriggered?: boolean;
  replyDeliverAtIso?: string[];
};

function computeBubbleDeliveryDates(
  bubbles: string[],
  now: Date,
  turnStartedAtMs?: number,
  delayConfig?: NewLiveChatDelayConfig
): Date[] {
  if (bubbles.length === 0) return [];
  if (!delayConfig?.delayEnabled) {
    return bubbles.map((_, idx) => new Date(now.getTime() + (idx + 1) * 150));
  }

  const initialPauseSec =
    typeof delayConfig.delaySeconds === 'number' && !Number.isNaN(delayConfig.delaySeconds)
      ? delayConfig.delaySeconds
      : 20;
  const typingSpeedCps = Math.max(Number(delayConfig.typingSpeedCps) || 30, 5);
  const bubblePauseSec = Number(delayConfig.bubbleDelaySeconds) || 1.5;
  const baseStartMs =
    turnStartedAtMs && turnStartedAtMs <= now.getTime() ? turnStartedAtMs : now.getTime();

  const dates: Date[] = [];
  for (let i = 0; i < bubbles.length; i++) {
    const bubbleText = bubbles[i] || '';
    if (i === 0) {
      if (initialPauseSec <= 0) {
        dates.push(new Date(now.getTime() + 150));
      } else {
        const charTypingMs = Math.round((bubbleText.length / typingSpeedCps) * 1000);
        const totalTargetMs = Math.min(
          Math.max(initialPauseSec * 1000, charTypingMs, 1500),
          60000
        );
        const deliverMs = Math.max(baseStartMs + totalTargetMs, now.getTime() + 1000);
        dates.push(new Date(deliverMs));
      }
    } else {
      const prevDeliverMs = dates[i - 1].getTime();
      const bubbleBaseMs = Math.round(bubblePauseSec * 1000);
      const secondCharMs = Math.round((bubbleText.length / (typingSpeedCps * 1.2)) * 1000);
      const nextDelay = Math.min(Math.max(bubbleBaseMs + secondCharMs, 1000), 12000);
      dates.push(new Date(prevDeliverMs + nextDelay));
    }
  }
  return dates;
}

const EXT_TO_IMAGE_MIME: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
};

function resolveLocalUploadPath(rawUrl: string): string | null {
  try {
    let pathname = rawUrl.trim();
    if (pathname.startsWith('http://') || pathname.startsWith('https://')) {
      pathname = new URL(pathname).pathname;
    }
    if (!pathname.startsWith('/uploads/chat-attachments/')) return null;
    const safeName = path.basename(pathname);
    if (!safeName || safeName.includes('..')) return null;
    return path.join(process.cwd(), 'public', 'uploads', 'chat-attachments', safeName);
  } catch {
    return null;
  }
}

async function resolveImageToDataUri(rawUrl: string): Promise<string | null> {
  if (!rawUrl) return null;
  if (rawUrl.startsWith('data:image/')) return rawUrl;

  const localPath = resolveLocalUploadPath(rawUrl);
  if (localPath && fs.existsSync(localPath)) {
    try {
      const stat = await fs.promises.stat(localPath);
      if (stat.size > 0 && stat.size <= 10 * 1024 * 1024) {
        const ext = path.extname(localPath).toLowerCase();
        const mime = EXT_TO_IMAGE_MIME[ext] || 'image/jpeg';
        const b64 = (await fs.promises.readFile(localPath)).toString('base64');
        return `data:${mime};base64,${b64}`;
      }
    } catch {
      return null;
    }
  }

  if (rawUrl.startsWith('https://')) {
    try {
      const res = await fetch(rawUrl, { signal: AbortSignal.timeout(4000) });
      if (!res.ok) return rawUrl;
      const contentType = (res.headers.get('content-type') || 'image/jpeg').split(';')[0];
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.length > 0 && buf.length <= 8 * 1024 * 1024 && contentType.startsWith('image/')) {
        return `data:${contentType};base64,${buf.toString('base64')}`;
      }
    } catch {
      return rawUrl;
    }
  }

  return rawUrl.startsWith('http://localhost') || rawUrl.startsWith('/') ? null : rawUrl;
}

async function readTextAttachmentSnippet(rawUrl: string): Promise<string | null> {
  const localPath = resolveLocalUploadPath(rawUrl);
  if (!localPath || !fs.existsSync(localPath)) return null;
  const ext = path.extname(localPath).toLowerCase();
  if (ext !== '.txt' && ext !== '.md') return null;
  try {
    const content = await fs.promises.readFile(localPath, 'utf8');
    return content.trim().slice(0, 1500);
  } catch {
    return null;
  }
}

/**
 * Executes the empirical, data-driven Website Live Chat LangGraph agent.
 * Built strictly according to the 93,000+ empirical message patterns
 * extracted from real human consulting data.
 */
export async function executeNewLiveChatAgent({
  sessionId,
  userMessage,
  attachments = [],
  imageUrl,
  platform = 'web',
  chatType = 'Live',
  skipPersistUserMessage = false,
  clientIp,
  turnStartedAtMs,
  delayConfig,
  brand: requestBrand,
}: NewLiveChatAgentOptions): Promise<NewLiveChatAgentResponse> {
  await connectDB();

  // 1. Fetch past conversation history from MongoDB ChatLog
  let chatLog = await ChatLogModel.findOne({
    senderPsid: sessionId,
  }).sort({ updatedAt: -1 });
  const brand = toBrandKey(chatLog?.brand ?? requestBrand);

  // No STOP / unsubscribe shortcut on the website: a visitor who is done simply leaves the page, and
  // "stop" in a live chat gets a normal reply. Opt-out handling stays on Messenger / Instagram (SMM).

  // Fast-path: Dedicated Domain Scope & Anti-Probe Guardrails (isolated in guardrails.ts)
  let linkedAuthorName = '';
  let linkedAgentNotes: any[] = [];
  if (chatLog?.leadId) {
    const linkedLead = await LeadModel.findById(chatLog.leadId).select('firstName lastName agentNotes').lean();
    if (linkedLead) {
      linkedAuthorName = `${linkedLead.firstName || ''} ${linkedLead.lastName || ''}`.trim();
      linkedAgentNotes = (linkedLead as any).agentNotes || [];
    }
  }
  if (!linkedAuthorName || linkedAuthorName.toLowerCase() === 'author') {
    const inferredName = extractAuthorNameFromTurns(chatLog?.messages || []);
    if (inferredName) {
      linkedAuthorName = inferredName;
    }
  }
  const activeAdvisorName = brandAdvisorName(getBrand(brand), chatLog?.rawWebhookPayload?.metadata?.advisorName || 'Alex');
  const recentContextText = (chatLog?.messages || [])
    .slice(-3)
    .map((m) => `${m.role === 'user' ? 'Visitor' : activeAdvisorName}: ${m.content}`)
    .join('\n');

  const incomingAttachments: Array<{ type?: string; url?: string; name?: string; size?: number }> = [
    ...(Array.isArray(attachments) ? attachments : []),
    ...(imageUrl && !(Array.isArray(attachments) && attachments.some((a) => a?.url === imageUrl))
      ? [{ type: 'image', url: imageUrl, name: 'Shared image' }]
      : []),
  ];

  const guardrailResult = await evaluateLiveChatGuardrails({
    userMessage,
    authorName: linkedAuthorName,
    advisorName: activeAdvisorName,
    recentContext: recentContextText,
    hasAttachments: incomingAttachments.length > 0,
  });

  if (guardrailResult.blocked && guardrailResult.reply) {
    console.warn(
      `🛡️ [New Live Chat Guardrail:${guardrailResult.layer}] Intercepted ${guardrailResult.category} query on session ${sessionId}.`
    );
    const now = new Date();
    const guardrailDeliverDates = computeBubbleDeliveryDates(
      [guardrailResult.reply],
      now,
      turnStartedAtMs,
      delayConfig
    );
    const guardrailDeliverAt = guardrailDeliverDates[0] || new Date(now.getTime() + 150);
    const guardrailTurns: IChatMessage[] = [];
    if (!skipPersistUserMessage) {
      guardrailTurns.push({ role: 'user', content: userMessage, timestamp: now });
    }
    guardrailTurns.push({
      role: 'agent',
      content: guardrailResult.reply,
      deliverAt: guardrailDeliverAt,
      timestamp: guardrailDeliverAt,
    });

    const preserveStage = chatLog?.conversationStage || 'DISCOVERY_PACING';
    chatLog = await ChatLogModel.findOneAndUpdate(
      chatLog?._id ? { _id: chatLog._id } : { senderPsid: sessionId },
      {
        $setOnInsert: {
          senderPsid: sessionId,
          platform: 'web',
          chatType: 'Live',
          chatStatus: 'ongoing',
          agentEnabled: true,
          chatOutcome: 'ongoing',
          conversationStage: preserveStage,
          brand,
        },
        $push: { messages: { $each: guardrailTurns } },
        $set: { updatedAt: now },
      },
      { upsert: true, returnDocument: 'after', sort: { updatedAt: -1 } }
    );

    return {
      sessionId,
      platform: 'web',
      reply: guardrailResult.reply,
      replies: [guardrailResult.reply],
      replyDeliverAtIso: [guardrailDeliverAt.toISOString()],
      stage: preserveStage,
      chatLogId: chatLog!._id.toString(),
      channel: 'live',
      callTriggered: false,
    };
  }

  // 2. Format past messages into LangChain BaseMessage objects
  const existingTurns = chatLog?.messages || [];
  const history: BaseMessage[] = [];

  for (const turn of existingTurns) {
    if (turn.role === 'user') {
      const prevAttNote =
        Array.isArray(turn.attachments) && turn.attachments.length > 0
          ? ` [Previously shared ${turn.attachments
            .map((a) => `${a.type || 'file'}${a.name ? `: ${a.name}` : ''}`)
            .join(', ')}]`
          : '';
      history.push(new HumanMessage(`${turn.content || ''}${prevAttNote}`.trim()));
    } else if (turn.role === 'agent') {
      history.push(new AIMessage(turn.content));
    }
  }

  // Build multimodal content for the current incoming user turn (resolving local uploads to base64 data URIs)
  const imageAttachments = incomingAttachments.filter(
    (a) =>
      a?.url &&
      (a.type === 'image' || /\.(jpeg|jpg|png|gif|webp)$/i.test(a.url))
  );
  const nonImageAttachments = incomingAttachments.filter(
    (a) =>
      a?.url &&
      !(a.type === 'image' || /\.(jpeg|jpg|png|gif|webp)$/i.test(a.url))
  );

  const nonImageNotes: string[] = [];
  for (const docAtt of nonImageAttachments) {
    const label = docAtt.name || docAtt.url || 'uploaded file';
    const sizeKb = typeof docAtt.size === 'number' ? `, ${Math.max(1, Math.round(docAtt.size / 1024))} KB` : '';
    const snippet = docAtt.url ? await readTextAttachmentSnippet(docAtt.url) : null;
    if (snippet) {
      nonImageNotes.push(`[Visitor attached ${docAtt.type || 'document'}: "${label}"${sizeKb}. Excerpt:\n"""\n${snippet}\n"""]`);
    } else {
      nonImageNotes.push(`[Visitor attached ${docAtt.type || 'document'}: "${label}"${sizeKb}]`);
    }
  }

  const baseTurnText =
    userMessage && !/^\[(sent|shared) (an )?(image|attachment)[^\]]*\]$/i.test(userMessage.trim())
      ? userMessage
      : imageAttachments.length > 0
        ? 'I am sharing this image for my book. What do you think?'
        : 'I just shared a file for my book project.';

  const fullTextPrompt = [baseTurnText, ...nonImageNotes].filter(Boolean).join('\n\n');

  let userContent: any = fullTextPrompt;
  if (imageAttachments.length > 0) {
    const resolvedUris = (
      await Promise.all(imageAttachments.map((a) => resolveImageToDataUri(a.url!)))
    ).filter((u): u is string => Boolean(u));

    if (resolvedUris.length > 0) {
      userContent = [
        { type: 'text', text: fullTextPrompt },
        ...resolvedUris.map((uri) => ({ type: 'image_url', image_url: { url: uri } })),
      ];
    }
  }

  // The turn may already be persisted, possibly as several bubbles: hand the agent one merged message.
  pushMergedVisitorTurn(history, userContent);

  // Inject human-to-agent instructions from the Lead record so Live Chat respects offline human updates
  const agentNotesDirective = formatAgentNotesBlock(linkedAgentNotes);
  if (agentNotesDirective) {
    history.unshift(
      new SystemMessage(
        `${agentNotesDirective}\nYou MUST incorporate these human updates seamlessly when replying to this author.`
      )
    );
  }

  const currentStage = chatLog?.conversationStage || 'DISCOVERY_PACING';

  // 3. Execute dedicated New Live Chat graph inside context store
  const executionContext: NewLiveChatSessionStore = {
    sessionId,
    brand,
    channel: 'live' as const,
    platform: 'web' as const,
    chatType: 'Live' as const,
    latestUserMessage: userMessage,
    clientIp: clientIp || chatLog?.ip || '',
    advisorName: activeAdvisorName,
  };

  const graphStartedAt = Date.now();
  const finalState = await activeNewLiveChatSessionStore.run(executionContext, async () => {
    return newLiveChatGraph.invoke({
      messages: history,
      conversationStage: currentStage,
    });
  });

  const nextStage = finalState.conversationStage || currentStage;
  const flowTrace = buildFlowTraceEntry(executionContext.turnTrace, nextStage, userMessage);
  logFlowTrace(sessionId, flowTrace);

  // 4. Extract agent reply
  const lastAIMessage = [...finalState.messages]
    .reverse()
    .find((m: BaseMessage) => m._getType() === 'ai' && !('tool_calls' in m && (m as any).tool_calls?.length > 0));

  let rawReply =
    (lastAIMessage?.content as string) ||
    "Hi there! How are you doing today? What genre is your book, or what kind of project are you working on?";

  // Redundant farewell guard, bot-joke repeat guard & technical jargon sanitizer
  if (isRedundantFarewell(rawReply, existingTurns) && !asksForVisitorContact(rawReply)) {
    rawReply = "I'm right here whenever you're ready to proceed with your book!";
  }
  const botJokeAlreadySentInHistory = existingTurns.some(
    (t) => t.role === 'agent' && /(?:1\s*\+\s*1\s*=\s*3|I am not a BOT)/i.test(t.content || '')
  );
  const companyPattern = escapeRegExp(getBrand(brand).company.legalName);
  if (botJokeAlreadySentInHistory) {
    rawReply = rawReply
      .replace(new RegExp(`I am not a BOT,\\s*1\\s*\\+\\s*1\\s*=\\s*3[\\s\\S]{0,140}?${companyPattern}\\.?\\s*`, 'gi'), '')
      .trim();
    if (!rawReply) {
      rawReply = getSessionWordingFor(brand).realPersonFallback;
    }
  } else {
    // Ensure a clean bubble break (\n\n) if the 1st-time bot-joke line was glued directly to the next sentence
    rawReply = rawReply.replace(new RegExp(`(${companyPattern}\\.)([^\\n])`, 'gi'), '$1\n\n$2');
  }
  rawReply = softenStockAcknowledgement(sanitizeTechnicalJargon(rawReply));

  // Normalize multi-line lists & paragraph breaks so 1-or-2 bubbles work naturally:
  // 1) Fix missing space after sentence-ending punctuation (e.g., "reach.What" -> "reach. What")
  // 2) Replace em-dashes and en-dashes between words with a clean comma or spaced hyphen so "understand—many" doesn't appear
  let normalizedReply = rawReply
    .replace(/\r\n/g, '\n')
    .replace(/`+/g, '')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/,?\s*and we never make unsolicited calls\.?/gi, '.')
    .replace(/\.\.+/g, '.')
    .replace(/([a-z0-9]{2,}[.!])([A-Z][a-z])/g, '$1 $2')
    .replace(/([a-zA-Z0-9])\s*[—–]\s*([a-zA-Z0-9])/g, '$1, $2')
    .replace(/\s*[—–]\s*/g, ' - ');

  // 2) Keep numbered steps & bullet lists attached to their intro header inside a SINGLE bubble
  //    (e.g., 6-step publishing process, 5-step distribution process, or 3 standard plans)
  normalizedReply = normalizedReply
    .replace(/(:\s*)\n\s*\n+(?=(?:Step\s*#?\d+|[-•*]|\d+[.)]))/gi, ':\n')
    .replace(/\n\s*\n+(?=(?:Step\s*#?\d+|[-•*]|\d+[.)])\s*)/gi, '\n');

  // 3) Split ONLY on explicit blank-line paragraph breaks (\n\n), preserving single \n inside a bubble
  let splitReplies = normalizedReply
    .split(/\n\s*\n+/)
    .map((s) =>
      s
        .split('\n')
        .map((line) => line.trim())
        .filter((line) => line.length > 0)
        .join('\n')
        .replace(/^["']([\s\S]*?)["']$/, '$1')
        .trim()
    )
    .filter((s) => s.length > 0);

  // 4) Cap at maximum 2 bubbles so multi-paragraph replies never flood the chat
  if (splitReplies.length > 2) {
    splitReplies = [
      splitReplies.slice(0, -1).join('\n'),
      splitReplies[splitReplies.length - 1],
    ];
  }

  const now = new Date();
  const bubbleDeliverDates = computeBubbleDeliveryDates(
    splitReplies,
    now,
    turnStartedAtMs,
    delayConfig
  );
  const updatedTurns: IChatMessage[] = [];

  if (!skipPersistUserMessage) {
    updatedTurns.push({
      role: 'user',
      content: userMessage,
      ...(incomingAttachments.length > 0 ? { attachments: incomingAttachments as any } : {}),
      timestamp: now,
    });
  }

  for (let i = 0; i < splitReplies.length; i++) {
    const singleReply = splitReplies[i];
    const deliverAt = bubbleDeliverDates[i] || new Date(now.getTime() + (i + 1) * 150);
    updatedTurns.push({
      role: 'agent',
      content: singleReply,
      deliverAt,
      timestamp: deliverAt,
    });
  }

  // 5. Check if admin paused AI (Human Takeover) mid-turn, or if call/leadId updated inside graph tools
  const reloadedChat = await ChatLogModel.findOne({ senderPsid: sessionId })
    .select('leadId chatOutcome agentEnabled messages')
    .lean();
  const callTriggered = reloadedChat?.chatOutcome === 'Call Triggered';

  // Anti-race guard: if a human consultant clicked Take Over / sent a reply while AI was thinking, abort AI reply!
  if (chatLog && reloadedChat?.agentEnabled === false) {
    return {
      sessionId,
      platform: 'web',
      reply: '',
      replies: [],
      stage: nextStage,
      chatLogId: chatLog._id.toString(),
      channel: 'live',
      callTriggered: false,
      humanTakeover: true,
    } as any;
  }

  // The visitor added to their question while we were writing: drop this reply, the next turn answers both.
  // Turns that already ran a tool (lead saved, call placed) are always delivered.
  const ranTool = finalState.messages.slice(history.length).some((m: BaseMessage) => m._getType() === 'tool');
  if (chatLog && !ranTool && isSupersededByNewerMessage(reloadedChat?.messages as IChatMessage[], userMessage, graphStartedAt)) {
    return { sessionId, platform: 'web', reply: '', replies: [], stage: nextStage, chatLogId: chatLog._id.toString(), channel: 'live', callTriggered: false };
  }

  // 6. Update or create ChatLog atomically so concurrent admin messages are never clobbered
  const allSessionTurns = [...existingTurns, ...updatedTurns];
  const resolvedAuthorName =
    extractAuthorNameFromTurns(allSessionTurns as any) ||
    extractAuthorNameFromMessages(allSessionTurns as any) ||
    ((finalState as any)?.llmExtractedAuthorName as string | null) ||
    null;
  const existingVisitorName = chatLog?.rawWebhookPayload?.visitor?.name;
  const shouldPersistVisitorName =
    Boolean(resolvedAuthorName) &&
    !isPlaceholderName(resolvedAuthorName) &&
    isPlaceholderName(existingVisitorName);
  const resolvedNameParts = shouldPersistVisitorName
    ? resolvedAuthorName!.trim().split(/\s+/)
    : [];

  if (!chatLog) {
    chatLog = new ChatLogModel({
      senderPsid: sessionId,
      brand,
      platform: 'web',
      chatType: 'Live',
      chatStatus: callTriggered ? 'completed' : 'ongoing',
      agentEnabled: true,
      chatOutcome: callTriggered ? 'Call Triggered' : 'ongoing',
      messages: updatedTurns,
      stageTrace: [flowTrace],
      visitorLastSeenAt: now,
      conversationStage: nextStage as any,
      ...(shouldPersistVisitorName
        ? {
          rawWebhookPayload: {
            visitor: {
              name: resolvedAuthorName!.trim(),
              firstName: resolvedNameParts[0] || resolvedAuthorName!.trim(),
              lastName: resolvedNameParts.slice(1).join(' '),
            },
          },
        }
        : {}),
      ...(reloadedChat?.leadId ? { leadId: reloadedChat.leadId } : {}),
    });
    await chatLog.save();
  } else {
    // Mark all prior outbound messages before this new AI turn as seen (since visitor just sent a reply)
    await ChatLogModel.updateOne(
      { _id: chatLog._id },
      {
        $set: {
          visitorLastSeenAt: now,
          'messages.$[outbound].seen': true,
          'messages.$[outbound].seenAt': now,
        },
      },
      {
        arrayFilters: [
          {
            'outbound.role': { $in: ['agent', 'admin', 'assistant'] },
            'outbound.seen': { $ne: true },
            'outbound.deliverAt': { $not: { $gt: now } },
          },
        ],
      }
    );

    const setFields: Record<string, any> = {
      conversationStage: nextStage as any,
      visitorLastSeenAt: now,
      updatedAt: now,
    };
    if (shouldPersistVisitorName) {
      setFields['rawWebhookPayload.visitor.name'] = resolvedAuthorName!.trim();
      setFields['rawWebhookPayload.visitor.firstName'] =
        resolvedNameParts[0] || resolvedAuthorName!.trim();
      setFields['rawWebhookPayload.visitor.lastName'] = resolvedNameParts.slice(1).join(' ');
    }
    if (reloadedChat?.leadId && !chatLog.leadId) {
      setFields.leadId = reloadedChat.leadId;
    }
    if (callTriggered) {
      setFields.chatOutcome = 'Call Triggered';
    }
    const atomicUpdated = await ChatLogModel.findByIdAndUpdate(
      chatLog._id,
      {
        $push: {
          messages: { $each: updatedTurns },
          stageTrace: { $each: [flowTrace], $slice: -FLOW_TRACE_MAX_ENTRIES },
        },
        $set: setFields,
      },
      { returnDocument: 'after' }
    );
    if (atomicUpdated) {
      chatLog = atomicUpdated;
    }
  }

  // 7. Real-time sync: ensure the linked Lead always holds the ENTIRE up-to-date conversation in Lead.context
  const activeLeadId = chatLog.leadId || reloadedChat?.leadId;
  if (activeLeadId) {
    try {
      const leadDoc = await LeadModel.findById(activeLeadId).lean();
      if (leadDoc) {
        const currentLeadFullName = `${leadDoc.firstName || ''} ${leadDoc.lastName || ''}`.trim();
        const bestAuthorName =
          !isPlaceholderName(leadDoc.firstName) && currentLeadFullName
            ? currentLeadFullName
            : resolvedAuthorName && !isPlaceholderName(resolvedAuthorName)
              ? resolvedAuthorName.trim()
              : currentLeadFullName;
        const syncedLeadContext = buildLeadConversationContext({
          messages: chatLog.messages || [],
          authorName: bestAuthorName,
          existingContext: leadDoc.context,
          agentNotes: (leadDoc as any).agentNotes,
        });
        const leadSetFields: Record<string, any> = { context: syncedLeadContext };
        if (
          isPlaceholderName(leadDoc.firstName) &&
          resolvedAuthorName &&
          !isPlaceholderName(resolvedAuthorName)
        ) {
          const lParts = resolvedAuthorName.trim().split(/\s+/);
          leadSetFields.firstName = lParts[0] || resolvedAuthorName.trim();
          leadSetFields.lastName = lParts.slice(1).join(' ');
        }
        await LeadModel.updateOne({ _id: activeLeadId }, { $set: leadSetFields });
      }
    } catch (syncErr: any) {
      console.warn('⚠️ [New Live Chat Agent] Failed to sync full conversation to Lead.context:', syncErr.message);
    }
  }

  return {
    sessionId,
    platform: 'web',
    reply: splitReplies.join('\n\n'),
    replies: splitReplies,
    replyDeliverAtIso: bubbleDeliverDates.map((d) => d.toISOString()),
    stage: nextStage,
    chatLogId: chatLog._id.toString(),
    channel: 'live',
    callTriggered,
  };
}
