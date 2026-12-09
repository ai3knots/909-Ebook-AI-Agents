/**
 * One-off backfill: every document created before multi-brand support belongs to MPH.
 * Stamps `brand: 'mph'` on brand-scoped collections, and `brands: ['mph']` on users, wherever
 * the field is missing. Safe to re-run.
 *
 * Usage (dry run by default):
 *   npx tsx --env-file=.env scripts/backfill_brand_mph.ts          # counts only
 *   npx tsx --env-file=.env scripts/backfill_brand_mph.ts --apply  # writes
 */
import type { Model } from 'mongoose';
import connectDB from '@/lib/mongodb';
import Lead from '@/models/Lead';
import ChatLog from '@/models/ChatLog';
import EmailOutbox from '@/models/EmailOutbox';
import EmailMessage from '@/models/EmailMessage';
import Notification from '@/models/Notification';
import User from '@/models/User';

const MISSING = { brand: { $exists: false } };
type BrandScopedModel = Model<{ brand?: string }>;
const BRAND_MODELS = ([
  ['Lead', Lead],
  ['ChatLog', ChatLog],
  ['EmailOutbox', EmailOutbox],
  ['EmailMessage', EmailMessage],
  ['Notification', Notification],
] as Array<[string, unknown]>) as Array<[string, BrandScopedModel]>;

async function main() {
  const apply = process.argv.includes('--apply');
  await connectDB();

  const counts = await Promise.all([
    ...BRAND_MODELS.map(([, model]) => model.countDocuments(MISSING)),
    User.countDocuments({ brands: { $exists: false } }),
  ]);
  BRAND_MODELS.forEach(([name], i) => console.log(`${name.padEnd(13)} missing brand: ${counts[i]}`));
  console.log(`${'User'.padEnd(13)} missing brands: ${counts[BRAND_MODELS.length]}`);

  if (!apply) {
    console.log('Dry run. Re-run with --apply to write.');
    process.exit(0);
  }

  const results = await Promise.all([
    ...BRAND_MODELS.map(([, model]) => model.updateMany(MISSING, { $set: { brand: 'mph' } })),
    User.updateMany({ brands: { $exists: false } }, { $set: { brands: ['mph'] } }),
  ]);
  console.log(`Updated: ${results.map((r) => r.modifiedCount).join(', ')}`);
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
