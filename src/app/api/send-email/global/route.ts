import {
  handleSinglePlanProposalPost,
  type SinglePlanProposalConfig,
} from '@/services/mail/proposalEmailRoute.service';

const GLOBAL_PROPOSAL_CONFIG: SinglePlanProposalConfig = {
  planKey: 'global',
  planTitle: 'Global Publishing Plan',
  defaultPrice: '$599',
  successMessage: 'Global executive proposal email sent successfully!',
  features: [
    'Professional Editing',
    'Professional Formatting according to International Publishing Standards',
    'Typesetting: e-book, Paperback and Hardcover',
    'Professional Proofreading & Final Revision',
    'Authors Central Page: Author Intro on the Platform for Branding',
    'Book Profile & Summary Discussion',
    'Print-on-demand services - No limit of purchase',
    'Book Categorization & Optimization',
    'Keyword Enhancement, Integration, and Optimization',
    'Publishing on 10 Platforms (Barnes & Noble, Amazon, IngramSpark, Google Books, Apple Books, Books Express, KOBO, Draft2Digital, Chapters Indigo, Walmart)',
    'Customized Cover Design (front, spine and back)',
    'Multiple Book Formats: eBook, Paperback & Hardcover',
    'Unlimited Revisions',
    'ISBN and Barcode Assignment',
    'Dedicated Project Manager Support',
    'Copyright Registration',
  ],
};

export async function POST(request: Request) {
  return handleSinglePlanProposalPost(request, GLOBAL_PROPOSAL_CONFIG);
}
