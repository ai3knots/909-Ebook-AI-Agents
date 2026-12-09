/**
 * Dashboard colours per brand workspace. Pure and client-safe.
 *
 * Tailwind v4 colour classes read CSS variables (`bg-amber-500` uses `var(--color-amber-500)`).
 * Setting those variables on <body> re-colours every amber/orange class in the dashboard to the
 * brand's palette at once. Brands without a dashboard theme get no overrides (the gold look).
 */
import type { CSSProperties } from 'react';
import { COLOR_SHADES, type BrandKey, type ColorScale } from './types';
import { getBrand } from './index';

function scaleVars(tailwindColor: string, scale: ColorScale): Record<string, string> {
  const vars: Record<string, string> = {};
  for (const shade of COLOR_SHADES) vars[`--color-${tailwindColor}-${shade}`] = scale[shade];
  return vars;
}

/** Inline style for <body>: empty for brands that keep the default dashboard colours. */
export function dashboardThemeVars(brandKey: BrandKey): CSSProperties | undefined {
  const theme = getBrand(brandKey).dashboard;
  if (!theme) return undefined;
  return {
    ...scaleVars('amber', theme.accent),
    ...scaleVars('orange', theme.accentAlt),
    '--dash-sidebar': theme.sidebarBg,
    '--dash-glow': theme.glowRgb,
  } as CSSProperties;
}
