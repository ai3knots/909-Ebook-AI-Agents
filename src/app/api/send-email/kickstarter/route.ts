import {
  handleSinglePlanProposalPost,
  type SinglePlanProposalConfig,
} from '@/services/mail/proposalEmailRoute.service';

const KICKSTARTER_PROPOSAL_CONFIG: SinglePlanProposalConfig = {
  planKey: 'kickstarter',
  planTitle: 'Kickstarter Publishing Plan',
  defaultPrice: '$199',
  successMessage: 'Kickstarter executive proposal email sent successfully!',
  features: [
    'Professional Editing',
    'Professional Formatting according to International Publishing Standards',
    'Typesetting: e-book, Paperback & Hardcover',
    'Proofreading & Final Revision',
    "Experts' Feedback on the Manuscript",
    'Print-on-demand services - No limit on purchases',
    'Unlimited Revisions - Making endless changes',
    'Publication on 5 platforms (Amazon Kindle, IngramSpark, Barnes & Noble, Kobo, and Walmart)',
    'Customized Cover Design (front, spine and back)',
    "Author's Profile Creation and Book Profile",
    'Multiple Book Formats - e-book, Paperback & Hardcover',
    'ISBN and Barcode',
    'Dedicated Project Manager',
  ],
};

export async function POST(request: Request) {
  return handleSinglePlanProposalPost(request, KICKSTARTER_PROPOSAL_CONFIG);
}
