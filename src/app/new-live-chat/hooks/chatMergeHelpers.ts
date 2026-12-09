import { getLeadIdStr } from '../components/types';

export function isInternalEmbedUrl(url?: string | null): boolean {
  return typeof url === 'string' && url.toLowerCase().includes('/embed/chat');
}

function isPendingAiMessage(msg: any): boolean {
  return Boolean(
    (msg?.role === 'agent' || msg?.role === 'assistant') &&
      msg?.deliverAt &&
      new Date(msg.deliverAt).getTime() > Date.now() - 15000
  );
}

export function mergeMessagesPreservingSeen(
  existingMsgs: any[],
  incomingMsgs: any[] | null
): any[] {
  if (!incomingMsgs) return existingMsgs;

  if (incomingMsgs.length === 0) {
    const hasOnlyPendingAi = existingMsgs.every(isPendingAiMessage);
    return existingMsgs.length > 0 && hasOnlyPendingAi ? [] : existingMsgs;
  }

  if (existingMsgs.length > 0 && incomingMsgs.length < existingMsgs.length) {
    const deliveredExisting = existingMsgs.filter((em) => !isPendingAiMessage(em));
    if (incomingMsgs.length < deliveredExisting.length) {
      return existingMsgs;
    }
  }

  const seenByMid = new Map<string, any>();
  for (const em of existingMsgs) {
    const mid = em?.mid || em?.id;
    if (mid && em?.seen) {
      seenByMid.set(String(mid), em);
    }
  }

  return incomingMsgs.map((im, idx) => {
    const mid = im?.mid || im?.id;
    const prevByMid = mid ? seenByMid.get(String(mid)) : undefined;
    const prevAtIdx = existingMsgs[idx];
    const sameAtIdx =
      prevAtIdx &&
      prevAtIdx.role === im?.role &&
      (prevAtIdx.content || prevAtIdx.text || '') === (im?.content || im?.text || '');
    const seenFromExisting = prevByMid?.seen || (sameAtIdx ? prevAtIdx?.seen : false);
    const seenAtFromExisting = prevByMid?.seenAt || (sameAtIdx ? prevAtIdx?.seenAt : undefined);

    if (im?.seen || !seenFromExisting) return im;
    return {
      ...im,
      seen: true,
      ...(seenAtFromExisting ? { seenAt: seenAtFromExisting } : {}),
    };
  });
}

function pickPreferredUrl(incomingUrl?: string | null, existingUrl?: string | null): string | undefined {
  if (incomingUrl && !isInternalEmbedUrl(incomingUrl)) return incomingUrl;
  if (existingUrl && !isInternalEmbedUrl(existingUrl)) return existingUrl;
  return incomingUrl || existingUrl || undefined;
}

export function mergeChatRecord(existing: any, incoming: any): any {
  if (!existing) return incoming;
  if (!incoming) return existing;

  const existingMsgs = Array.isArray(existing.messages) ? existing.messages : [];
  const incomingMsgs = Array.isArray(incoming.messages) ? incoming.messages : null;
  const mergedMessages = mergeMessagesPreservingSeen(existingMsgs, incomingMsgs);

  const existingLid = getLeadIdStr(existing.leadId);
  const incomingLid = getLeadIdStr(incoming.leadId);
  const mergedLeadId =
    incoming.leadId && typeof incoming.leadId === 'object'
      ? incoming.leadId
      : existing.leadId &&
          typeof existing.leadId === 'object' &&
          (!incomingLid || incomingLid === existingLid)
        ? existing.leadId
        : incoming.leadId ?? existing.leadId;

  const mergedPageUrl = pickPreferredUrl(incoming.pageUrl, existing.pageUrl);
  const existingVisitor = existing.rawWebhookPayload?.visitor || {};
  const incomingVisitor = incoming.rawWebhookPayload?.visitor || {};
  const mergedVisitorPageUrl = pickPreferredUrl(incomingVisitor.pageUrl, existingVisitor.pageUrl);

  const mergedRawWebhookPayload =
    existing.rawWebhookPayload || incoming.rawWebhookPayload
      ? {
          ...(existing.rawWebhookPayload || {}),
          ...(incoming.rawWebhookPayload || {}),
          visitor: {
            ...existingVisitor,
            ...incomingVisitor,
            ...(mergedVisitorPageUrl ? { pageUrl: mergedVisitorPageUrl } : {}),
          },
          metadata: {
            ...(existing.rawWebhookPayload?.metadata || {}),
            ...(incoming.rawWebhookPayload?.metadata || {}),
          },
        }
      : undefined;

  return {
    ...existing,
    ...incoming,
    messages: mergedMessages,
    leadId: mergedLeadId,
    visitorLastSeenAt: incoming.visitorLastSeenAt || existing.visitorLastSeenAt,
    ...(mergedPageUrl ? { pageUrl: mergedPageUrl } : {}),
    ...(mergedRawWebhookPayload ? { rawWebhookPayload: mergedRawWebhookPayload } : {}),
  };
}

export function playVisitorAlertChime(): void {
  if (typeof window === 'undefined') return;
  try {
    const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(587.33, ctx.currentTime); // D5
    osc.frequency.setValueAtTime(880, ctx.currentTime + 0.11); // A5
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.35);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.36);
  } catch {
    // Ignore if browser blocks audio before user interaction
  }
}
