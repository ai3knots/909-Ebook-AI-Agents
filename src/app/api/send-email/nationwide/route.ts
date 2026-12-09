import {
  handleSinglePlanProposalPost,
  type SinglePlanProposalConfig,
} from '@/services/mail/proposalEmailRoute.service';

const NATIONWIDE_PROPOSAL_CONFIG: SinglePlanProposalConfig = {
  planKey: 'nationwide',
  planTitle: 'Nationwide Publishing Plan',
  defaultPrice: '$399',
  successMessage: 'Nationwide executive proposal email sent successfully!',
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
    'Premium ISBN and Barcode',
    'Dedicated Project Manager',
  ],
};

export async function POST(request: Request) {
  return handleSinglePlanProposalPost(request, NATIONWIDE_PROPOSAL_CONFIG);
}
