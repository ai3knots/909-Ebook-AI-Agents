export type WidgetMode = 'ai' | 'human';

export interface WidgetControllerConfig {
  activeWidget: WidgetMode;
  aiScriptUrl: string;
  humanTimeScriptUrl: string;
  humanEmbedScriptUrl: string;
  humanDataSite: string;
  humanDataBrand: string;
  updatedAt: string;
}

export interface WidgetControllerUpdateInput {
  activeWidget?: WidgetMode;
  aiScriptUrl?: string;
  humanTimeScriptUrl?: string;
  humanEmbedScriptUrl?: string;
  humanDataSite?: string;
  humanDataBrand?: string;
}

export const WIDGET_CONTROLLER_CONFIG_KEY = 'widget_controller_config';

export const DEFAULT_WIDGET_CONTROLLER_ORIGIN =
  'https://ai.marketingandpublishingstudiollc.com';

export const DEFAULT_WIDGET_CONTROLLER_CONFIG: WidgetControllerConfig = {
  activeWidget: 'ai',
  aiScriptUrl: 'https://ai.marketingandpublishingstudiollc.com/widget.js?v=4.2',
  humanTimeScriptUrl: 'https://livechat.360cloud.site/assets/js/lc-time.js?v=1793285843',
  humanEmbedScriptUrl: 'https://livechat.360cloud.site/widget/embed.js?v=1793374357',
  humanDataSite: 'https://livechat.360cloud.site',
  humanDataBrand: 'marketingandpublishinghousellc',
  updatedAt: new Date(0).toISOString(),
};

export function isValidWidgetMode(value: unknown): value is WidgetMode {
  return value === 'ai' || value === 'human';
}

function sanitizeHttpUrl(value: unknown, fallback: string): string {
  if (typeof value !== 'string') return fallback;
  const trimmed = value.trim();
  if (!trimmed) return fallback;
  if (/^https?:\/\/\S+$/i.test(trimmed)) return trimmed;
  return fallback;
}

function sanitizeBrandKey(value: unknown, fallback: string): string {
  if (typeof value !== 'string') return fallback;
  const trimmed = value.trim();
  if (!trimmed) return fallback;
  return /^[a-zA-Z0-9._-]+$/.test(trimmed) ? trimmed : fallback;
}

function resolveUpdatedAtIso(value: unknown): string {
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return value.toISOString();
  }
  if (typeof value === 'string' && value.trim()) {
    const parsed = new Date(value);
    if (!Number.isNaN(parsed.getTime())) return parsed.toISOString();
  }
  return DEFAULT_WIDGET_CONTROLLER_CONFIG.updatedAt;
}

/**
 * Normalizes any raw DB/disk/request object into a guaranteed valid WidgetControllerConfig.
 */
export function normalizeWidgetControllerConfig(
  raw?: Partial<WidgetControllerConfig> | Partial<Record<string, unknown>> | null
): WidgetControllerConfig {
  const src = (raw || {}) as Partial<Record<string, unknown>>;
  return {
    activeWidget: isValidWidgetMode(src.activeWidget)
      ? src.activeWidget
      : DEFAULT_WIDGET_CONTROLLER_CONFIG.activeWidget,
    aiScriptUrl: sanitizeHttpUrl(src.aiScriptUrl, DEFAULT_WIDGET_CONTROLLER_CONFIG.aiScriptUrl),
    humanTimeScriptUrl: sanitizeHttpUrl(
      src.humanTimeScriptUrl,
      DEFAULT_WIDGET_CONTROLLER_CONFIG.humanTimeScriptUrl
    ),
    humanEmbedScriptUrl: sanitizeHttpUrl(
      src.humanEmbedScriptUrl,
      DEFAULT_WIDGET_CONTROLLER_CONFIG.humanEmbedScriptUrl
    ),
    humanDataSite: sanitizeHttpUrl(
      src.humanDataSite,
      DEFAULT_WIDGET_CONTROLLER_CONFIG.humanDataSite
    ),
    humanDataBrand: sanitizeBrandKey(
      src.humanDataBrand,
      DEFAULT_WIDGET_CONTROLLER_CONFIG.humanDataBrand
    ),
    updatedAt: resolveUpdatedAtIso(src.updatedAt),
  };
}

/**
 * Returns the single permanent website embed snippet for the conditional widget controller.
 */
export function buildWidgetControllerSnippet(origin?: string): string {
  const cleanOrigin = (origin || DEFAULT_WIDGET_CONTROLLER_ORIGIN).replace(/\/+$/, '');
  return `<script src="${cleanOrigin}/widget-controller.js" async></script>`;
}
