/**
 * Ghostwriting + Publishing plan content (process steps, tiers, deliverables) shared by the proposal email.
 * Pure data: wording here is what authors read, so change it deliberately.
 */

export const GHOSTWRITING_PROCESS = [
  {
    step: 'Consultation',
    description: 'To begin with, we start off with a consultation call with an experienced book-writing consultant. During this call, they will attentively listen to your story, allowing them to conduct a thorough review.'
  },
  {
    step: 'Outline Creation',
    description: 'Within two business days following the consultation, they will craft a professional outline of your book, which will be sent to you for review.'
  },
  {
    step: 'Chapter Writing & Communication',
    description: 'Once you\'ve approved the outline, we proceed to the chapter writing phase, where we work methodically, chapter by chapter. You will have direct communication with our writing team, enabling you to discuss each chapter individually. Each chapter will be delivered to you within 3 to 4 business days.'
  },
  {
    step: 'Review & Feedback',
    description: 'Your role is to provide feedback to ensure that our writers are meeting your requirements and delivering the highest quality work.'
  },
  {
    step: 'Cover Design',
    description: 'While your book is in the writing phase, we will engage a graphic designer to create 3 to 4 book cover options based on your ideas. Your task will be to select the cover that aligns best with your vision, which will then be featured on your book.'
  },
  {
    step: 'Publishing & Release',
    description: 'Furthermore, once the editing and reviewing process is finalized, we will introduce you to our team of publishing experts. They will assist you in releasing your book on premium platforms.'
  },
  {
    step: 'Rights & Royalties',
    description: 'Importantly, we do not claim any credit or royalties for your work. The book will remain under your name from inception to completion of the project.'
  },
  {
    step: 'Support',
    description: 'Throughout the entire process, a dedicated project manager will be available to provide assistance at every step of the journey.'
  }
];

export interface GhostwritingTierConfig {
  tierKey: 'amazon' | 'nationwide' | 'global';
  planTitle: string;
  platformFeature: string;
  defaultPrice: number;
}

export function resolveGhostwritingTierConfig(planTier?: string): GhostwritingTierConfig {
  const normalized = (planTier || '').trim().toLowerCase();
  if (normalized === 'global' || normalized === 'worldwide') {
    return {
      tierKey: 'global',
      planTitle: 'Global Ghostwriting + Publishing Plan',
      platformFeature:
        'Publication across Global retail platforms (Amazon, Barnes & Noble, Apple Books, Kobo & Worldwide Distribution)',
      defaultPrice: 1899,
    };
  }
  if (normalized === 'nationwide') {
    return {
      tierKey: 'nationwide',
      planTitle: 'Nationwide Ghostwriting + Publishing Plan',
      platformFeature:
        'Publication across Nationwide retail platforms (Amazon, Barnes & Noble, Walmart & major US retailers)',
      defaultPrice: 1499,
    };
  }
  return {
    tierKey: 'amazon',
    planTitle: 'Ghostwriting + Amazon Publishing Plan',
    platformFeature: 'Publication on Amazon',
    defaultPrice: 1099,
  };
}

export function parsePlanPrice(rawPrice: unknown, fallback: number): number {
  if (typeof rawPrice === 'number' && Number.isFinite(rawPrice) && rawPrice > 0) {
    return Math.round(rawPrice);
  }
  if (typeof rawPrice === 'string') {
    const cleaned = Number(rawPrice.replace(/[^0-9.]/g, ''));
    if (Number.isFinite(cleaned) && cleaned > 0) {
      return Math.round(cleaned);
    }
  }
  return fallback;
}

export function buildGhostwritingFeatures(platformFeature: string): string[] {
  return [
    'Writing Pages (Up to 70-80 pages)',
    'Meetings and discussions for the storyline.',
    'Drafting chapters and reviewing',
    'Professional Proofreading.',
    'Editing and Refining the story',
    'Layout Adjustment—Page Design.',
    'Formatting—Structuring Content: eBook, Paperback & Hardcover.',
    'Customized Cover Design (Front, spine and Back).',
    'Unlimited Revisions - Making endless changes.',
    'Authors Central Page.',
    platformFeature,
    'Multiple Book Formats- eBook and Paperback and Hardcover',
    'Print on Demand Setup.',
    'Premium ISBN and Barcode.',
    '100% Ownership Rights.',
    'Dedicated Project Manager.',
  ];
}
