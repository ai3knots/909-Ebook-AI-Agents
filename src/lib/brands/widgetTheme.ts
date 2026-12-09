/**
 * Live chat widget theming. Pure and client-safe.
 *
 * The React widget reads its colours from CSS variables (`--wt-*`) set on its root element, so the
 * same components render in any brand's colours. Without a theme the variables fall back to MPH.
 */
import type { CSSProperties } from 'react';
import type { BrandKey, BrandWidgetTheme } from './types';
import { getBrand } from './index';

/** CSS variables for the widget root, e.g. `style={widgetThemeCssVars(theme)}`. */
export function widgetThemeCssVars(theme: BrandWidgetTheme): CSSProperties {
  return {
    '--wt-shell': theme.shellBg,
    '--wt-header-from': theme.headerFrom,
    '--wt-header-via': theme.headerVia,
    '--wt-accent': theme.accent,
    '--wt-accent-mid': theme.accentMid,
    '--wt-accent-to': theme.accentTo,
    '--wt-accent-light': theme.accentLight,
    '--wt-bubble-meta': theme.bubbleMeta,
    '--wt-launcher-from': theme.launcherFrom,
    '--wt-launcher-to': theme.launcherTo,
    '--wt-glow': theme.glowRgb,
  } as CSSProperties;
}

export interface WidgetLauncherTheme {
  brand: BrandKey;
  companyName: string;
  subtitle: string;
  theme: BrandWidgetTheme;
  /** Advisor shown on the launcher; avatarSrc is a path on the app host. */
  advisor: { name: string; avatarSrc: string } | null;
}

/** What public/widget.js needs to draw the launcher and frame in the brand's colours. */
export function widgetLauncherTheme(brandKey: BrandKey): WidgetLauncherTheme {
  const brand = getBrand(brandKey);
  return {
    brand: brand.key,
    companyName: brand.company.legalName,
    subtitle: brand.widget.launcherSubtitle,
    theme: brand.widget.theme,
    advisor: brand.advisor ? { name: brand.advisor.name, avatarSrc: brand.advisor.avatarSrc } : null,
  };
}
