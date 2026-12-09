import type { MarketingCatalog } from './types';

const titles = (...items: string[]) => items.map((title) => ({ title }));

/** Customized marketing plans from Sales (2026-12-02). Feature wording is theirs: change it only on their word. */
export const CUSTOMIZED_PLANS: MarketingCatalog = {
  keys: ['two_month', 'three_month'],
  plans: {
    two_month: {
      id: 'two_month',
      name: 'Customized Marketing - 2 Months',
      badgeText: '2 MONTHS',
      colorHex: '#10b981',
      durationMonths: 2,
      minPrice: 699,
      maxPrice: 699,
      priceLabel: '$699',
      complimentaryPublishing: false,
      complimentaryNote: 'Marketing only. Book publishing is not included.',
      features: titles(
        'Social Media Pages creation',
        'Social Media Marketing on Facebook and Instagram',
        '2 Custom Blog Posts (Per Month)',
        '2 Custom Articles on popular outlets/newspapers (Per Month)',
        '1 Press Release',
        '30-second Video Book Trailer to captivate readers',
        'SEO (Search Engine Optimization) for increased visibility',
        'Keyword Optimization',
        'Amazon Optimization',
        'Dedicated Project Manager Support',
        'Monthly Reports'
      ),
    },
    three_month: {
      id: 'three_month',
      name: 'Customized Marketing - 3 Months',
      badgeText: '3 MONTHS',
      colorHex: '#f59e0b',
      durationMonths: 3,
      minPrice: 1199,
      maxPrice: 1199,
      priceLabel: '$1,199',
      complimentaryPublishing: false,
      complimentaryNote: 'Marketing only. Book publishing is not included.',
      features: titles(
        'Social Media Marketing on Facebook and Instagram',
        'Keyword Enhancement, Integration, and Optimization',
        'Social Media Integration on website (Facebook, Instagram, Twitter, LinkedIn)',
        '30-second Video Book Trailer',
        '3 Custom Articles in outlets/newspapers (Per Month)',
        '3 Custom Blog Posts (Per Month)',
        '3 Articles on high domain websites (Per Month)',
        "Author's Self-Promotional Video - 20 seconds",
        'Everipedia Page Creation',
        'Book Reviews & Ratings (up to 25)',
        'Blurb & Metadata Optimization',
        'Creative & Editorial Reviews for Amazon',
        'Dedicated Project Manager Support'
      ),
    },
  },
  signals: {
    two_month: {
      keywords: /\b(2[\s-]*months?|two[\s-]*months?|press\s*release|monthly\s*reports?|social\s*media\s*pages?|amazon\s*optimi[sz]ation)\b/i,
      quoted: /(?:2|two)[\s-]*months?[^\n]{0,90}\$699\b|\$699\b[^\n]{0,60}(?:2|two)[\s-]*months?|marketing[^\n]{0,60}\$699\b/gi,
      summary: 'Customized Marketing - 2 Months, $699: social pages and Facebook/Instagram marketing, 2 blog posts and 2 articles per month, 1 press release, 30-second video trailer, SEO, keyword and Amazon optimization, monthly reports, project manager.',
    },
    three_month: {
      keywords: /\b(3[\s-]*months?|three[\s-]*months?|everipedia|reviews?\s*(?:and|&)\s*ratings?|high[\s-]*domain|promotional\s*video|editorial\s*reviews?)\b/i,
      quoted: /\$1,?199\b(?!\s*(?:-|–|—|to)\s*\$?\d)/gi,
      summary: 'Customized Marketing - 3 Months, $1,199: Facebook/Instagram marketing, keyword optimization, social integration on the website, 30-second video trailer, 20-second author video, 3 blog posts, 3 articles and 3 high-domain articles per month, Everipedia page, book reviews and ratings (up to 25), blurb and metadata optimization, creative and editorial reviews for Amazon, project manager.',
    },
  },
  publishingRule: 'These are marketing plans only. Book publishing is NOT included and nothing is complimentary: if the author also needs publishing, it is a separate publishing plan with its own price.',
  neverPromise: 'Never promise a bestseller tag, a number of sales, star ratings or positive reviews, TV or named-newspaper coverage, test marketing or bookstore placement: they are not part of these plans.',
};
