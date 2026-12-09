/**
 * One-off backfill for the PPC origin tag.
 *  - Leads created by Alex's chat-to-call ("Website Live Chat (New Flow)") → bot_ppc.
 *  - Other website leads (sign-up form / live chat) with no tag → unknown (the widget mode was
 *    never recorded for them, so it is not guessed).
 *
 * Usage (dry run by default):
 *   npx tsx --env-file=.env scripts/backfill_ppc_origin.ts          # counts only
 *   npx tsx --env-file=.env scripts/backfill_ppc_origin.ts --apply  # writes
 */
import connectDB from '@/lib/mongodb';
import Lead from '@/models/Lead';

const UNTAGGED = { ppcOrigin: { $exists: false } };
const ALEX_FILTER = { ...UNTAGGED, leadSource: 'Website Live Chat (New Flow)' };
const OTHER_WEBSITE_FILTER = {
  ...UNTAGGED,
  leadSource: { $ne: 'Website Live Chat (New Flow)' },
  $or: [
    { leadSource: 'signup_form' },
    { source: 'Website Sign Up' },
    { leadSource: /live\s*chat|website\s*chat|ppc/i },
    { source: /live\s*chat|website\s*chat/i },
  ],
};

async function main() {
  const apply = process.argv.includes('--apply');
  await connectDB();

  const [alexCount, otherCount] = await Promise.all([
    Lead.countDocuments(ALEX_FILTER),
    Lead.countDocuments(OTHER_WEBSITE_FILTER),
  ]);
  console.log(`Alex chat-to-call leads → bot_ppc: ${alexCount}`);
  console.log(`Other website leads → unknown:     ${otherCount}`);

  if (!apply) {
    console.log('Dry run. Re-run with --apply to write.');
    process.exit(0);
  }

  const [alexRes, otherRes] = await Promise.all([
    Lead.updateMany(ALEX_FILTER, { $set: { ppcOrigin: 'bot_ppc', widgetModeAtCapture: 'ai' } }),
    Lead.updateMany(OTHER_WEBSITE_FILTER, { $set: { ppcOrigin: 'unknown' } }),
  ]);
  console.log(`Updated: bot_ppc=${alexRes.modifiedCount}, unknown=${otherRes.modifiedCount}`);
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
