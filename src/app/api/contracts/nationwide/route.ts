import { NextRequest } from 'next/server';
import {
  handleContractGet,
  handleContractPost,
  type ContractRoutePlanConfig,
} from '@/services/contracts/contractRoute.service';

const NATIONWIDE_CONTRACT_CONFIG: ContractRoutePlanConfig = {
  slug: 'nationwide',
  defaultGetPlanName: 'Essential Reach Publishing Plan',
  defaultPostPlanName: 'Nationwide Publishing Plan',
  defaultPrice: '$1,099',
  scopeOfServices: [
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

export async function GET(request: NextRequest) {
  return handleContractGet(request, NATIONWIDE_CONTRACT_CONFIG);
}

export async function POST(request: NextRequest) {
  return handleContractPost(request, NATIONWIDE_CONTRACT_CONFIG);
}
