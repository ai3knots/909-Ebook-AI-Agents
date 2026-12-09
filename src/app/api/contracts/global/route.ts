import { NextRequest } from 'next/server';
import {
  handleContractGet,
  handleContractPost,
  type ContractRoutePlanConfig,
} from '@/services/contracts/contractRoute.service';

const GLOBAL_CONTRACT_CONFIG: ContractRoutePlanConfig = {
  slug: 'global',
  defaultGetPlanName: 'Global Publishing Plan',
  defaultPostPlanName: 'Global Publishing Plan',
  defaultPrice: '$1,699',
  scopeOfServices: [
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

export async function GET(request: NextRequest) {
  return handleContractGet(request, GLOBAL_CONTRACT_CONFIG);
}

export async function POST(request: NextRequest) {
  return handleContractPost(request, GLOBAL_CONTRACT_CONFIG);
}
