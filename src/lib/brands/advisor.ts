/**
 * Who the visitor chats with, per brand. Pure and client-safe.
 *
 * A brand with its own `advisor` (Studio: Michael) always shows that advisor, whatever the shared
 * Live Chat settings or a chat's stored metadata say. Brands without one (MPH) keep the shared
 * advisor from Live Chat settings (Alex), exactly as before.
 */
import { LIVE_CHAT_ADVISOR, resolveLiveChatAdvisorName } from '@/lib/liveChatAdvisorConfig';
import type { BrandConfig, BrandKey } from './types';
import { getBrand } from './index';

/** Advisor first name for this brand; `configuredName` is the shared settings / stored value. */
export function brandAdvisorName(brand: BrandConfig, configuredName?: string | null): string {
  return brand.advisor?.name ?? resolveLiveChatAdvisorName(configuredName);
}

/** Avatar path (under /public) for this brand's advisor. */
export function brandAdvisorAvatar(brand: BrandConfig): string {
  return brand.advisor?.avatarSrc ?? LIVE_CHAT_ADVISOR.widgetAvatarSrc;
}

/** Dashboard runtime config with the advisor name of the workspace brand (MPH keeps the settings). */
export function withBrandAdvisor<T extends { advisorName?: string }>(config: T, brandKey: BrandKey): T {
  const brand = getBrand(brandKey);
  return brand.advisor ? { ...config, advisorName: brand.advisor.name } : config;
}
