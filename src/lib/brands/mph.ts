import type { BrandConfig } from './types';

/**
 * Marketing And Publishing House LLC: the original brand.
 * Call-first live chat (Alex), AI voice calls and billing.
 * These values were moved here unchanged from the old hardcoded constants. Keep them
 * byte-identical: the email kit and the live chat prompts render them.
 */
export const MPH_BRAND = {
  key: 'mph',
  company: {
    legalName: 'Marketing And Publishing House LLC',
    displayName: 'Marketing & Publishing House',
    badge: 'MPH',
    tagline: 'Bringing Stories To Life',
    blurb: 'Providing end-to-end author services, professional editing, custom cover designs & worldwide distribution.',
    websiteUrl: 'https://marketingandpublishinghousellc.com/',
    websiteLabel: 'www.marketingandpublishinghousellc.com',
    address: '11th Floor, 1155 Perimeter Center West, Atlanta, GA 30338',
    phone: '+1 972 430 9144',
    portfolioUrl: 'https://marketingandpublishinghousellc.com/portfolio',
  },
  domains: ['marketingandpublishinghousellc.com', 'thebestdevsolutions.space'],
  colors: {
    primary: '#ff9900',
    onPrimary: '#0b0f19',
    primaryText: '#b45309',
    dark: '#0b0f19',
    darkBorder: '#1e293b',
    onDark: '#ffffff',
    onDarkMuted: '#cbd5e1',
    pageBg: '#f1f5f9',
    cardBg: '#ffffff',
    cardBorder: '#e2e8f0',
    panelBg: '#f8fafc',
    heading: '#0b0f19',
    text: '#334155',
    muted: '#64748b',
    faint: '#94a3b8',
    divider: '#cbd5e1',
    highlightBg: '#fff7ed',
    highlightBorder: '#fed7aa',
    highlightText: '#9a3412',
  },
  widget: {
    title: 'Marketing And Publishing House LLC - Live Chat',
    accent: '#ff9900',
    launcherSubtitle: 'Author Consultant • Online',
    // The exact colours the widget hardcoded before brands existed (amber/orange on near-black).
    theme: {
      shellBg: '#090D14',
      headerFrom: '#090D14',
      headerVia: '#141B26',
      accent: '#f59e0b',
      accentMid: '#d97706',
      accentTo: '#ea580c',
      accentLight: '#fbbf24',
      bubbleMeta: '#fef3c7',
      launcherFrom: '#090D14',
      launcherTo: '#171E2C',
      glowRgb: '245, 158, 11',
    },
  },
  email: {
    envSuffix: '',
    senderLabel: 'Marketing & Publishing House',
  },
  chat: {
    mode: 'call_first',
    leadSource: 'Website Live Chat (New Flow)',
  },
  capabilities: {
    aiOutboundCall: true,
    scheduleCall: true,
    proposalEmail: true,
    billing: true,
    aiCallOnSignup: true,
    socialChannels: true,
    adminTools: true,
    leadChatInbox: false,
  },
} as const satisfies BrandConfig;
