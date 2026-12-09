import type { BrandConfig } from './types';

/**
 * Marketing And Publishing Studio LLC (marketingandpublishingstudiollc.com).
 * Lead-only live chat: the chat captures the lead and a human from the Studio team calls back.
 * There are no AI voice calls and no billing. Colours come from the website (--primary #344276,
 * --secondary #5ca8ff, --dark #10142f).
 */
export const MPS_BRAND = {
  key: 'mps',
  company: {
    legalName: 'Marketing And Publishing Studio LLC',
    displayName: 'Marketing & Publishing Studio',
    badge: 'MPS',
    tagline: 'Your story. Our expertise. One published book.',
    blurb: 'Book writing, editing, cover design, publishing and marketing for aspiring and established authors.',
    websiteUrl: 'https://marketingandpublishingstudiollc.com/',
    websiteLabel: 'www.marketingandpublishingstudiollc.com',
    address: '11th Floor, 1155 Perimeter Center West, Atlanta, GA 30338',
    phone: '(470) 205-9981',
    // No dedicated portfolio page yet; the homepage shows the book showcase.
    portfolioUrl: 'https://marketingandpublishingstudiollc.com/',
    logoUrl: 'https://marketingandpublishingstudiollc.com/assets/images/logo.webp',
  },
  domains: ['marketingandpublishingstudiollc.com'],
  colors: {
    primary: '#344276',
    onPrimary: '#ffffff',
    primaryText: '#344276',
    dark: '#10142f',
    darkBorder: '#283152',
    onDark: '#ffffff',
    onDarkMuted: '#cbd5e1',
    pageBg: '#f7f7fb',
    cardBg: '#ffffff',
    cardBorder: '#e2e8f0',
    panelBg: '#f8fafc',
    heading: '#10142f',
    text: '#334155',
    muted: '#5f6472',
    faint: '#94a3b8',
    divider: '#cbd5e1',
    highlightBg: '#eef4ff',
    highlightBorder: '#d7dcef',
    highlightText: '#24356f',
  },
  widget: {
    title: 'Marketing And Publishing Studio LLC - Live Chat',
    accent: '#344276',
    launcherSubtitle: 'Publishing Consultant • Online',
    // Navy and light blue from the Studio website.
    theme: {
      shellBg: '#10142f',
      headerFrom: '#10142f',
      headerVia: '#283152',
      accent: '#344276',
      accentMid: '#3f5aa6',
      accentTo: '#5ca8ff',
      accentLight: '#5ca8ff',
      bubbleMeta: '#e0ecff',
      launcherFrom: '#10142f',
      launcherTo: '#283152',
      glowRgb: '92, 168, 255',
    },
  },
  email: {
    envSuffix: 'MPS',
    senderLabel: 'Marketing & Publishing Studio',
  },
  advisor: {
    name: 'Michael',
    avatarSrc: '/advisors/michael.jpg',
  },
  chat: {
    mode: 'lead_only',
    leadSource: 'Studio Live Chat',
  },
  capabilities: {
    aiOutboundCall: false,
    scheduleCall: false,
    proposalEmail: false,
    billing: false,
    aiCallOnSignup: false,
    socialChannels: false,
    adminTools: false,
    leadChatInbox: true,
  },
  // Dashboard in the Studio colours: navy #344276, light blue #5ca8ff, dark #10142f.
  dashboard: {
    accent: {
      '50': '#eef4ff',
      '100': '#dde8fd',
      '200': '#c3d5f8',
      '300': '#93b6f0',
      '400': '#5ca8ff',
      '500': '#3f63b8',
      '600': '#344276',
      '700': '#2b3866',
      '800': '#232d52',
      '900': '#1b2342',
      '950': '#10142f',
    },
    accentAlt: {
      '50': '#eef6ff',
      '100': '#dcecff',
      '200': '#bddcff',
      '300': '#8fc4ff',
      '400': '#6fb4ff',
      '500': '#5ca8ff',
      '600': '#4a8ce6',
      '700': '#3b72c4',
      '800': '#2f5c9e',
      '900': '#284c80',
      '950': '#172a4a',
    },
    sidebarBg: '#10142f',
    glowRgb: '92, 168, 255',
  },
} as const satisfies BrandConfig;
