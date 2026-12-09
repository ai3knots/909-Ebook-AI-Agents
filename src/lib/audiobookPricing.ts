export type AudiobookNarrationType = 'human' | 'ai';
export type PublishingTierKey = 'kickstarter' | 'nationwide' | 'global';
export type GhostwritingTierKey = 'amazon' | 'nationwide' | 'global';

export interface HumanAudiobookQuote {
  wordCount: number;
  minPrice: number;
  midPrice: number;
  maxPrice: number;
}

export interface AiAudiobookQuote {
  pageCount: number;
  tierLabel: string;
  minPrice: number;
  midPrice: number;
  maxPrice: number;
}

export interface BundleLineItem {
  label: string;
  min: number;
  max: number;
  complimentary?: boolean;
}

export interface BundleQuoteResult {
  narrationType: AudiobookNarrationType;
  items: BundleLineItem[];
  complimentaryPublishingApplied: boolean;
  totalMin: number;
  totalMax: number;
  formattedTotal: string;
  formattedBreakdown: string;
}

const PUBLISHING_TIER_PRICES: Record<PublishingTierKey, { label: string; price: number }> = {
  kickstarter: { label: 'Kickstarter Publishing Plan', price: 699 },
  nationwide: { label: 'Nationwide Publishing Plan', price: 999 },
  global: { label: 'Global Publishing Plan', price: 1799 },
};

const GHOSTWRITING_TIER_PRICES: Record<GhostwritingTierKey, { label: string; price: number }> = {
  amazon: { label: 'Ghostwriting + Amazon Publishing Plan', price: 1099 },
  nationwide: { label: 'Nationwide Ghostwriting + Publishing Plan', price: 1499 },
  global: { label: 'Global Ghostwriting + Publishing Plan', price: 1899 },
};

export function estimateWordsFromPages(pages: number): number {
  return Math.max(250, Math.round(pages * 250));
}

export function estimatePagesFromWords(words: number): number {
  return Math.max(1, Math.round(words / 250));
}

export function formatMoney(amount: number): string {
  return `$${Math.round(amount).toLocaleString('en-US')}`;
}

export function formatMoneyRange(min: number, max: number): string {
  const rMin = Math.round(min);
  const rMax = Math.round(max);
  return rMin === rMax ? formatMoney(rMin) : `${formatMoney(rMin)} to ${formatMoney(rMax)}`;
}

export function calculateHumanAudiobookPrice(wordCount: number): HumanAudiobookQuote {
  const safeWords = Math.max(1000, Math.round(wordCount));
  return {
    wordCount: safeWords,
    minPrice: Math.round(safeWords * 0.1),
    midPrice: Math.round(safeWords * 0.2),
    maxPrice: Math.round(safeWords * 0.3),
  };
}

export function calculateAiAudiobookPrice(pageCount: number): AiAudiobookQuote {
  const safePages = Math.max(1, Math.round(pageCount));
  if (safePages <= 300) {
    return {
      pageCount: safePages,
      tierLabel: 'AI Generated Audiobook (100-300 Pages)',
      minPrice: 500,
      midPrice: 550,
      maxPrice: 600,
    };
  }
  if (safePages <= 500) {
    return {
      pageCount: safePages,
      tierLabel: 'AI Generated Audiobook (300-500 Pages)',
      minPrice: 700,
      midPrice: 800,
      maxPrice: 900,
    };
  }
  const scale = safePages / 500;
  return {
    pageCount: safePages,
    tierLabel: `AI Generated Audiobook (${safePages} Pages / 500+ Tier)`,
    minPrice: Math.round(scale * 900),
    midPrice: Math.round(scale * 1000),
    maxPrice: Math.round(scale * 1100),
  };
}

export function extractWordAndPageCounts(text: string): {
  wordCount: number | null;
  pageCount: number | null;
} {
  const clean = text || '';
  let wordCount: number | null = null;
  let pageCount: number | null = null;

  const wordMatch = clean.match(/\b(\d[\d,]*(?:\.\d+)?)\s*(k)?\s*words?\b/i);
  if (wordMatch) {
    const rawNum = Number(wordMatch[1].replace(/,/g, ''));
    if (Number.isFinite(rawNum) && rawNum > 0) {
      wordCount = Math.round(wordMatch[2] ? rawNum * 1000 : rawNum);
    }
  }

  const pageMatch = clean.match(/\b(\d[\d,]*)[\s-]*(?:pages?|pgs?)\b/i);
  if (pageMatch) {
    const rawPages = Number(pageMatch[1].replace(/,/g, ''));
    if (Number.isFinite(rawPages) && rawPages > 0) {
      pageCount = Math.round(rawPages);
    }
  }

  return { wordCount, pageCount };
}

export function calculateCombinedBundleQuote(params: {
  narrationType: AudiobookNarrationType;
  wordCount?: number | null;
  pageCount?: number | null;
  includePublishing?: boolean;
  publishingTier?: PublishingTierKey | null;
  includeGhostwriting?: boolean;
  ghostwritingTier?: GhostwritingTierKey | null;
}): BundleQuoteResult {
  const items: BundleLineItem[] = [];
  const { narrationType } = params;
  const resolvedWords =
    params.wordCount && params.wordCount > 0
      ? params.wordCount
      : estimateWordsFromPages(params.pageCount || 200);
  const resolvedPages =
    params.pageCount && params.pageCount > 0
      ? params.pageCount
      : estimatePagesFromWords(resolvedWords);

  let complimentaryPublishingApplied = false;

  if (narrationType === 'human') {
    const h = calculateHumanAudiobookPrice(resolvedWords);
    items.push({
      label: `Human Narrated Audiobook (${h.wordCount.toLocaleString('en-US')} words @ $0.10-$0.30/word)`,
      min: h.minPrice,
      max: h.maxPrice,
    });
    if (params.includePublishing && !params.includeGhostwriting) {
      const pubTier = PUBLISHING_TIER_PRICES[params.publishingTier || 'nationwide'];
      items.push({
        label: `${pubTier.label} (Complimentary with Human Narrated Audiobook)`,
        min: 0,
        max: 0,
        complimentary: true,
      });
      complimentaryPublishingApplied = true;
    }
  } else {
    const ai = calculateAiAudiobookPrice(resolvedPages);
    items.push({
      label: ai.tierLabel,
      min: ai.minPrice,
      max: ai.maxPrice,
    });
    if (params.includePublishing && !params.includeGhostwriting) {
      const pubTier = PUBLISHING_TIER_PRICES[params.publishingTier || 'nationwide'];
      items.push({
        label: pubTier.label,
        min: pubTier.price,
        max: pubTier.price,
      });
    }
  }

  if (params.includeGhostwriting) {
    const gwTier = GHOSTWRITING_TIER_PRICES[params.ghostwritingTier || 'amazon'];
    items.push({
      label: gwTier.label,
      min: gwTier.price,
      max: gwTier.price,
    });
    if (narrationType === 'human') {
      complimentaryPublishingApplied = true;
    }
  }

  const totalMin = items.reduce((sum, item) => sum + item.min, 0);
  const totalMax = items.reduce((sum, item) => sum + item.max, 0);
  const formattedTotal = formatMoneyRange(totalMin, totalMax);
  const lines = items.map((it) =>
    it.complimentary ? `• ${it.label}: $0 (Complimentary)` : `• ${it.label}: ${formatMoneyRange(it.min, it.max)}`
  );
  lines.push(`• Overall Payment Total: ${formattedTotal}`);

  return {
    narrationType,
    items,
    complimentaryPublishingApplied,
    totalMin,
    totalMax,
    formattedTotal,
    formattedBreakdown: lines.join('\n'),
  };
}
