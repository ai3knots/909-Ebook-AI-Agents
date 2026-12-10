import type { Message } from './types';

export function extractSanitizedPageUrl(raw?: string | null): string | undefined {
  if (!raw || typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  if (trimmed.toLowerCase().includes('/embed/chat')) {
    try {
      const parsed = new URL(trimmed, 'https://ai.marketingandpublishingstudiollc.com');
      const nested = parsed.searchParams.get('pageUrl');
      if (nested && !nested.toLowerCase().includes('/embed/chat')) {
        return nested.trim();
      }
      const nestedRef = parsed.searchParams.get('ref') || parsed.searchParams.get('referrer');
      if (nestedRef && !nestedRef.toLowerCase().includes('/embed/chat')) {
        return nestedRef.trim();
      }
    } catch {
      return undefined;
    }
    return undefined;
  }
  return trimmed;
}

export function getVisitorContext(): {
  pageUrl?: string;
  pageTitle?: string;
  referrer?: string;
  timeZone?: string;
  /** `data-brand` hint forwarded by widget.js; the server trusts the page domain first. */
  brand?: string;
} {
  if (typeof window === 'undefined') return {};
  try {
    const params = new URLSearchParams(window.location.search);
    const pageUrl =
      extractSanitizedPageUrl(params.get('pageUrl')) ||
      extractSanitizedPageUrl(document.referrer) ||
      extractSanitizedPageUrl(window.location.href);
    const pageTitle = params.get('pageTitle') || document.title || '';
    const referrer =
      extractSanitizedPageUrl(params.get('ref') || params.get('referrer') || '') || '';
    const brand = (params.get('brand') || '').trim().toLowerCase();
    let timeZone = '';
    try {
      timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
    } catch {
      // Ignore unsupported Intl timezone
    }

    return {
      pageUrl: pageUrl || undefined,
      pageTitle: pageTitle || undefined,
      referrer: referrer || undefined,
      timeZone: timeZone || undefined,
      brand: brand || undefined,
    };
  } catch {
    return {};
  }
}

const memoryStorage = new Map<string, string>();

export const safeStorage = {
  getItem: (key: string): string | null => {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        const val = window.localStorage.getItem(key);
        if (val !== null) return val;
      }
    } catch {
      // Fallback to memory storage
    }
    return memoryStorage.get(key) || null;
  },
  setItem: (key: string, value: string): void => {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem(key, value);
      }
    } catch {
      // Fallback to memory storage
    }
    memoryStorage.set(key, value);
  },
  removeItem: (key: string): void => {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.removeItem(key);
      }
    } catch {
      // Fallback to memory storage
    }
    memoryStorage.delete(key);
  },
};

export function playMessageChime(): void {
  if (typeof window === 'undefined') return;
  try {
    const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    const now = ctx.currentTime;
    osc.frequency.setValueAtTime(587.33, now);
    osc.frequency.exponentialRampToValueAtTime(880, now + 0.08);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.12, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.28);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.3);
  } catch {
    // Quiet fail if browser autoplay policy restricts audio before interaction
  }
}

export function detectClearChatVisibility(showClearChat?: boolean): boolean {
  if (typeof showClearChat === 'boolean') return showClearChat;
  if (typeof window === 'undefined') return false;
  try {
    const params = new URLSearchParams(window.location.search);
    const hasPreviewParam =
      params.get('preview') === '1' ||
      params.get('preview') === 'true' ||
      params.get('test') === '1';

    const pageUrlParam = (params.get('pageUrl') || '').toLowerCase();
    const referrer = (document.referrer || '').toLowerCase();
    const currentHref = window.location.href.toLowerCase();
    const currentPath = window.location.pathname.toLowerCase();

    const isPreviewPage =
      pageUrlParam.includes('preview.html') ||
      referrer.includes('preview.html') ||
      currentHref.includes('preview.html') ||
      currentPath.includes('preview.html');

    return hasPreviewParam || isPreviewPage;
  } catch {
    return false;
  }
}

export function isVisibleWidgetMessage(msg: any): boolean {
  const txt = String(msg?.text || msg?.content || '');
  return (
    msg?.role !== 'system' &&
    !txt.startsWith('📞 Automated Outbound Call') &&
    !txt.startsWith('[SYSTEM_EVENT')
  );
}

export function computeReplyWaitMs(params: {
  isDelayEnabled: boolean;
  bubbleIndex: number;
  bubbleText: string;
  serverDeliverIso?: string;
  serverNowOffsetMs: number;
  initialPauseSec: number;
  typingSpeedCps: number;
  bubblePauseSec: number;
  requestStartedAt: number;
}): number {
  if (!params.isDelayEnabled) return 200;

  const serverDeliverMs = params.serverDeliverIso
    ? new Date(params.serverDeliverIso).getTime()
    : NaN;
  if (!Number.isNaN(serverDeliverMs)) {
    return Math.max(
      serverDeliverMs - (Date.now() + params.serverNowOffsetMs),
      params.bubbleIndex === 0 ? 500 : 400
    );
  }

  if (params.bubbleIndex === 0) {
    if (params.initialPauseSec <= 0) return 150;
    const charTypingMs = Math.round((params.bubbleText.length / params.typingSpeedCps) * 1000);
    const jitter = Math.round((Math.random() * 0.1 - 0.05) * charTypingMs);
    const totalTargetMs = Math.min(
      Math.max(params.initialPauseSec * 1000, charTypingMs + jitter, 1500),
      60000
    );
    return Math.max(totalTargetMs - (Date.now() - params.requestStartedAt), 500);
  }

  const bubbleBaseMs = Math.round(params.bubblePauseSec * 1000);
  const secondCharMs = Math.round((params.bubbleText.length / (params.typingSpeedCps * 1.2)) * 1000);
  return Math.min(Math.max(bubbleBaseMs + secondCharMs, 1000), 12000);
}

export function isScheduleConfirmationText(text: string): boolean {
  return /\b(scheduled your (call|callback)|connect with you tomorrow|speak with you then|looking forward to speaking with you|have a wonderful day|talk soon)\b/i.test(
    text
  );
}

export function formatShortTimeNow(): string {
  return new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export function createSessionId(): string {
  return `web_user_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
}

export function dedupeConsecutiveMessages(raw: Message[]): Message[] {
  const deduped: Message[] = [];
  for (const sm of raw) {
    const last = deduped[deduped.length - 1];
    if (!last || last.role !== sm.role || last.text.trim() !== sm.text.trim()) {
      deduped.push(sm);
    }
  }
  return deduped;
}
