/**
 * Brand registry types. Pure and dependency-free: safe in client, server, prompts and scripts.
 *
 * A brand is one public website (with its own live chat widget, mailbox and dashboard workspace)
 * served by this single codebase. Adding a brand = one config file + its env vars.
 */
/** This project is the Studio fork: Studio (mps) is the only brand. */
export const BRAND_KEYS = ['mps'] as const;
export type BrandKey = (typeof BRAND_KEYS)[number];

/**
 * How the live chat ends a conversation:
 * - `call_first`: Alex captures contact details and places / schedules an AI voice call.
 * - `lead_only`: the chat only captures the lead; a human from the team calls back.
 */
export type BrandChatMode = 'call_first' | 'lead_only';

export interface BrandCapabilities {
  /** Live chat may place an immediate AI outbound call. */
  aiOutboundCall: boolean;
  /** Live chat may schedule a follow-up AI call. */
  scheduleCall: boolean;
  /** Live chat may send the proposal / plan email. */
  proposalEmail: boolean;
  /** Invoices, pay links and the billing agents. */
  billing: boolean;
  /** Sign-up form leads may be auto-called by the AI. */
  aiCallOnSignup: boolean;
  /** Messenger / Instagram chats and their follow-ups. */
  socialChannels: boolean;
  /** Operations pages: shared mailbox, batches, live stats, Inngest health, voice agent settings. */
  adminTools: boolean;
  /** Simple Live Chats inbox (/lead-chats) for lead-only brands, instead of the call-centred hub. */
  leadChatInbox: boolean;
}

export interface BrandEmailColors {
  primary: string;
  onPrimary: string;
  primaryText: string;
  dark: string;
  darkBorder: string;
  onDark: string;
  onDarkMuted: string;
  pageBg: string;
  cardBg: string;
  cardBorder: string;
  panelBg: string;
  heading: string;
  text: string;
  muted: string;
  faint: string;
  divider: string;
  highlightBg: string;
  highlightBorder: string;
  highlightText: string;
}

export interface BrandCompany {
  legalName: string;
  displayName: string;
  badge: string;
  tagline: string;
  blurb: string;
  websiteUrl: string;
  websiteLabel: string;
  address: string;
  phone: string;
  /** Work samples link the chat shares when a visitor asks for proof. */
  portfolioUrl: string;
  logoUrl?: string;
  /** Browser tab icon (small square image). Brands without one keep the 3Knots icon. */
  faviconUrl?: string;
  /** Home-screen icon for phones (180x180). */
  appleIconUrl?: string;
}

/**
 * Colours of the live chat widget (the embedded chat window and the launcher on the host site).
 * Hex values only: they become CSS variables and are also sent to public/widget.js.
 */
export interface BrandWidgetTheme {
  /** Frame/background behind the chat window. */
  shellBg: string;
  /** Header gradient. */
  headerFrom: string;
  headerVia: string;
  /** Primary accent (send button, visitor bubbles, focus ring) and its gradient end. */
  accent: string;
  accentMid: string;
  accentTo: string;
  /** Lighter accent for icons and hover text on dark backgrounds. */
  accentLight: string;
  /** Small text (time, read receipt) inside the visitor's accent-coloured bubbles. */
  bubbleMeta: string;
  /** Floating launcher background gradient and its glow colour (rgb triplet "r, g, b"). */
  launcherFrom: string;
  launcherTo: string;
  glowRgb: string;
}

export const COLOR_SHADES = ['50', '100', '200', '300', '400', '500', '600', '700', '800', '900', '950'] as const;
export type ColorShade = (typeof COLOR_SHADES)[number];
export type ColorScale = Record<ColorShade, string>;

/**
 * Dashboard colours for a brand's workspace. The dashboard is styled with Tailwind's amber/orange
 * classes; a brand that sets this re-maps those two colour scales (and the dark sidebar) to its own
 * colours, so every page follows without per-page changes. Brands without it keep the gold look.
 */
export interface BrandDashboardTheme {
  /** Replaces Tailwind `amber-*` (primary accent: buttons, active states, badges). */
  accent: ColorScale;
  /** Replaces Tailwind `orange-*` (gradient ends, secondary accents). */
  accentAlt: ColorScale;
  /** Sidebar / mobile nav background. */
  sidebarBg: string;
  /** Glow colour of active items as an rgb triplet "r, g, b". */
  glowRgb: string;
}

export interface BrandConfig {
  key: BrandKey;
  company: BrandCompany;
  /** Hostnames (no scheme). A host matches when equal to, or a subdomain of, an entry. */
  domains: readonly string[];
  colors: BrandEmailColors;
  widget: {
    /** Browser title of the embedded chat page. */
    title: string;
    /** Header accent for the chat widget. */
    accent: string;
    /** Second line of the floating launcher, under the advisor name. */
    launcherSubtitle: string;
    theme: BrandWidgetTheme;
  };
  email: {
    /**
     * Env-var suffix for this brand's mailbox, e.g. `MPS` reads `SMTP_USER_MPS`.
     * Empty = the legacy unsuffixed vars (`SMTP_USER`, ...).
     */
    envSuffix: string;
    /** Sender label shown as "<advisor> at <senderLabel>". */
    senderLabel: string;
  };
  chat: {
    mode: BrandChatMode;
    /** `leadSource` stamped on leads captured by this brand's live chat. */
    leadSource: string;
  };
  capabilities: BrandCapabilities;
  /** Optional dashboard re-colouring for this brand's workspace (see BrandDashboardTheme). */
  dashboard?: BrandDashboardTheme;
  /**
   * The chat advisor visitors talk to. Optional: without it the brand uses the shared live chat
   * advisor (Alex, renamed from Live Chat settings). See src/lib/brands/advisor.ts.
   */
  advisor?: BrandAdvisor;
}

export interface BrandAdvisor {
  /** First name the advisor introduces himself with. */
  name: string;
  /** Avatar path under /public (served from the app host), e.g. '/advisors/michael.jpg'. */
  avatarSrc: string;
}
