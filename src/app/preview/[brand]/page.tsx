import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { notFound } from 'next/navigation';
import { getBrand, isBrandKey } from '@/lib/brands';
import BrandPreviewSite from './BrandPreviewSite';

export const dynamic = 'force-dynamic';

type PreviewPageProps = { params: Promise<{ brand: string }> };

/** /preview/mph, /preview/mps: a brand's stand-in website with its live chat widget. */
async function loadBrand(params: PreviewPageProps['params']) {
  const { brand } = await params;
  const key = brand.toLowerCase();
  if (!isBrandKey(key)) notFound();
  return getBrand(key);
}

export async function generateMetadata({ params }: PreviewPageProps): Promise<Metadata> {
  const brand = await loadBrand(params);
  return { title: `${brand.company.displayName} | Live Chat Preview` };
}

export default async function BrandPreviewPage({ params }: PreviewPageProps) {
  const brand = await loadBrand(params);
  const headerStore = await headers();
  const host = headerStore.get('x-forwarded-host') || headerStore.get('host') || 'localhost:3000';
  const proto = headerStore.get('x-forwarded-proto') || (host.startsWith('localhost') ? 'http' : 'https');
  return <BrandPreviewSite brand={brand} origin={`${proto}://${host}`} />;
}
