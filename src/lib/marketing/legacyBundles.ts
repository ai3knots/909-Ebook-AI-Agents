import type { MarketingCatalog } from './types';

/**
 * The Starter / Silver / Gold bundles, kept aside (plans unchanged) while the customized 2 and 3 month plans are
 * live. Make them live again in catalog.ts. Chats that already quoted one of these prices are still honored.
 */
const PLANS: MarketingCatalog['plans'] = {
  starter: {
    id: 'starter',
    name: 'Book Publishing + Marketing Bundle (For Starters)',
    badgeText: 'STARTER BUNDLE',
    colorHex: '#10b981',
    durationMonths: null,
    minPrice: 1499,
    maxPrice: 1999,
    priceLabel: '$1,499-$1,999',
    complimentaryPublishing: false,
    complimentaryNote: 'Includes complete Professional Book Publishing + Foundation Marketing.',
    features: [
      {
        title: '1. Professional Book Publishing',
        description:
          'Professional Editing and Proofreading, Interior Formatting and Typesetting, Custom Book Cover Design, ISBN and Barcode Assistance, Copyright Registration Assistance, eBook and Paperback Publishing, Publishing on Amazon KDP, Barnes & Noble, Apple Books, and Google Books, and Amazon Author Central Setup.',
        outcome: 'A professionally prepared and published book available through major online retail platforms.',
      },
      {
        title: '2. Author Branding & Optimization',
        description:
          'Author Bio Development, Author Central Profile Optimization, Professional Author Profile Setup, Book Description and Metadata Optimization, and Keyword and Category Research.',
        outcome: 'A professional author identity and a stronger foundation for online discoverability.',
      },
      {
        title: '3. Social Media Foundation',
        description:
          'Setup of up to 2 social media profiles, Branded Profile Design, Promotional Graphics, and a Monthly Content Calendar.',
        outcome: 'A consistent and professional online presence.',
      },
      {
        title: '4. Initial Book Promotion',
        description:
          'Promotional Social Media Posts, Book Launch Announcement, Basic Audience Engagement Strategy, and Initial Marketing Campaign Planning.',
        outcome: 'Introduce the book to potential readers and establish initial brand awareness.',
      },
    ],
  },
  silver: {
    id: 'silver',
    name: 'The Silver Marketing Bundle (6 Months)',
    badgeText: '6 MONTHS VISIBILITY',
    colorHex: '#94a3b8',
    durationMonths: 6,
    minPrice: 4000,
    maxPrice: 6000,
    priceLabel: '$4,000-$6,000',
    complimentaryPublishing: true,
    complimentaryNote: 'If looking to publish too, Book Publishing is included Complimentary ($0).',
    features: [
      {
        title: '1. Extended Publishing on 15 Platforms',
        description:
          'Publish your book across 15 major platforms, reaching over 40,000 bookstores and libraries worldwide in eBook and paperback formats.',
        outcome: 'Greater visibility, wider audience reach, and increased sales opportunities.',
      },
      {
        title: '2. Design Optimization & Creation',
        description:
          'Professional banner designs, A/B testing, Author Central optimization, and A+ Content creation to maximize reader engagement.',
        outcome: 'Stronger branding, higher click-through rates, and improved conversions.',
      },
      {
        title: '3. Google Knowledge Panel',
        description:
          'Strengthen your online authority and eligibility for a Google Knowledge Panel through strategic branding and optimization.',
        outcome: 'Increased credibility, visibility, and author recognition.',
      },
      {
        title: '4. Social Media Presence & Credibility',
        description:
          'Professional setup and optimization of your social media profiles with consistent branding and audience-building strategies.',
        outcome: 'Enhanced credibility, stronger online presence, and increased reader trust.',
      },
      {
        title: '5. Social Media Marketing & Management',
        description:
          'Content creation, audience engagement, targeted advertising, and campaign optimization across major social platforms.',
        outcome: 'Increased brand awareness, audience growth, and book sales.',
      },
      {
        title: '6. Video Trailer Creation & Advertising',
        description:
          'Custom book trailers promoted through Facebook, Instagram, TikTok, YouTube, and other digital platforms.',
        outcome: 'Greater visibility, stronger engagement, and increased reader conversions.',
      },
      {
        title: '7. Search Engine Optimization (SEO)',
        description:
          'Social Media optimization, keyword implementation, technical SEO, and ongoing performance tracking.',
        outcome: 'Higher search rankings, increased organic traffic, and long-term discoverability.',
      },
    ],
  },
  gold: {
    id: 'gold',
    name: 'The Gold Marketing Bundle (12 Months)',
    badgeText: '12 MONTHS BESTSELLER & PR',
    colorHex: '#f59e0b',
    durationMonths: 12,
    minPrice: 6000,
    maxPrice: 8000,
    priceLabel: '$6,000-$8,000',
    complimentaryPublishing: true,
    complimentaryNote: 'If publishing is included: Basic / Nationwide / Global Publishing is Complimentary ($0).',
    features: [
      {
        title: '1. Extended Publishing on 15 Platforms',
        description:
          'Publish your book across 15 major platforms, reaching over 40,000 bookstores and libraries worldwide in eBook and paperback formats.',
        outcome: 'Greater visibility, wider audience reach, and increased sales opportunities.',
      },
      {
        title: '2. Design Optimization & Creation',
        description:
          'Professional banner designs, A/B testing, Author Central optimization, and A+ Content creation to maximize reader engagement.',
        outcome: 'Stronger branding, higher click-through rates, and improved conversions.',
      },
      {
        title: '3. Test Marketing',
        description:
          "Audience testing, reader feedback, market analysis, and pricing evaluation to refine your book's positioning before scaling.",
        outcome: 'Better targeting, stronger market positioning, and improved sales potential.',
      },
      {
        title: '4. Social Media Presence & Credibility',
        description:
          'Professional setup and optimization of your social media profiles with consistent branding and audience-building strategies.',
        outcome: 'Enhanced credibility, stronger online presence, and increased reader trust.',
      },
      {
        title: '5. Social Media Marketing & Management',
        description:
          'Content creation, audience engagement, targeted advertising, and campaign optimization across major social platforms.',
        outcome: 'Increased brand awareness, audience growth, and book sales.',
      },
      {
        title: '6. Video Trailer Creation & Advertising (12 Months)',
        description:
          'Custom book trailers promoted through Facebook, Instagram, TikTok, YouTube, and other digital platforms.',
        outcome: 'Greater visibility, stronger engagement, and increased reader conversions.',
      },
      {
        title: '7. Search Engine Optimization (SEO)',
        description:
          'Social Media optimization, keyword implementation, technical SEO, and ongoing performance tracking.',
        outcome: 'Higher search rankings, increased organic traffic, and long-term discoverability.',
      },
      {
        title: '8. Monthly Sales Reports',
        description:
          'Comprehensive monthly reports covering sales performance, marketing results, and audience growth.',
        outcome: 'Clear insights to measure progress and optimize future campaigns.',
      },
      {
        title: '9. Google Knowledge Panel',
        description:
          'Strengthen your online authority and eligibility for a Google Knowledge Panel through strategic branding and optimization.',
        outcome: 'Increased credibility, visibility, and author recognition.',
      },
      {
        title: '10. Amazon Bestseller Campaign & Management',
        description:
          'Amazon listing optimization, keyword strategy, advertising, category placement, and bestseller campaign management.',
        outcome: 'Higher rankings, increased visibility, and Guaranteed Amazon Best Seller Tag.',
      },
      {
        title: '11. News Featured Publications, Guest Posts, and PR Campaigns',
        description:
          'Strategic media exposure through press release creation & distribution, guest posts, media outreach, author interviews, and Press Releases on more than 500 news channels including Fox News and NY Times.',
        outcome: 'Increased credibility, enhanced online presence, wider audience reach, and greater book sales.',
      },
    ],
  },
};

export const LEGACY_BUNDLES: MarketingCatalog = {
  keys: ['starter', 'silver', 'gold'],
  plans: PLANS,
  signals: {
    starter: {
      keywords: /\b(starter|for\s*starters?|basic\s*marketing|publishing\s*\+\s*marketing|initial\s*book\s*promotion)\b/i,
      quoted: /\$1,?499\s*(?:-|–|—|to)\s*\$?1,?999/gi,
      summary: 'Book Publishing + Marketing Bundle (For Starters), $1,499-$1,999: professional publishing, author branding, up to 2 social profiles, initial promotion.',
    },
    silver: {
      keywords: /\b(silver|6\s*months?|six\s*months?|higher\s*level|15\s*platforms?|40,?000|knowledge\s*panel|a\+\s*content)\b/i,
      quoted: /\$4,?000\s*(?:-|–|—|to)\s*\$?6,?000/gi,
      summary: 'The Silver Marketing Bundle (6 Months), $4,000-$6,000: publishing on 15 platforms, A+ content, Google Knowledge Panel, social media marketing, video trailers and ads, SEO.',
    },
    gold: {
      keywords: /\b(gold|12\s*months?|one\s*year|advanced|bestseller|best\s*seller|pr\s*campaign|500\s*news|fox\s*news|ny\s*times|guest\s*post|test\s*marketing)\b/i,
      quoted: /\$6,?000\s*(?:-|–|—|to)\s*\$?8,?000/gi,
      summary: 'The Gold Marketing Bundle (12 Months), $6,000-$8,000: everything in Silver plus test marketing, sales reports, Amazon bestseller campaign and PR on 500+ news channels.',
    },
  },
  publishingRule: 'Book Publishing is complimentary ($0) with the Silver and Gold bundles; the Starter bundle already includes publishing.',
  neverPromise: 'Never promise sales figures beyond what the bundle describes.',
};
