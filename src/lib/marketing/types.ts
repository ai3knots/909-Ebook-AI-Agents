export type MarketingTierKey = 'starter' | 'silver' | 'gold' | 'two_month' | 'three_month';

export interface MarketingFeatureItem {
  title: string;
  description?: string;
  outcome?: string;
}

export interface MarketingPlanDefinition {
  id: MarketingTierKey;
  name: string;
  badgeText: string;
  colorHex: string;
  durationMonths: number | null;
  minPrice: number;
  maxPrice: number;
  priceLabel: string;
  complimentaryPublishing: boolean;
  complimentaryNote: string;
  features: MarketingFeatureItem[];
}

/** How a plan is recognised in a conversation and described in one line. */
export interface MarketingPlanSignals {
  /** Words the author or advisor use that point at this plan. */
  keywords: RegExp;
  /** The plan's price as quoted in a chat (global flag). */
  quoted: RegExp;
  /** One-line description for prompts. */
  summary: string;
}

/** A complete set of marketing plans. Exactly one catalog is live; see catalog.ts. */
export interface MarketingCatalog {
  /** Plan keys from smallest to largest. */
  keys: MarketingTierKey[];
  plans: Partial<Record<MarketingTierKey, MarketingPlanDefinition>>;
  signals: Partial<Record<MarketingTierKey, MarketingPlanSignals>>;
  /** How publishing relates to these plans. */
  publishingRule: string;
  /** Claims an advisor must not make about these plans. */
  neverPromise: string;
}
