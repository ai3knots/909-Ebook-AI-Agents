/**
 * One-off copy of Studio's data from the shared MPH database into Studio's own database.
 * Reads the source only; never writes to it. Upserts by _id, so it is safe to re-run.
 *
 * Copies:
 *   - brand-scoped records with brand 'mps' (leads, chats, emails, notifications)
 *   - call logs of those leads, follow-ups of those chats
 *   - users granted the 'mps' brand
 *   - app-wide settings (AppSetting, FollowUpSettings), so the app starts with the same config
 *
 * Usage (dry run by default: counts only):
 *   SOURCE_MONGODB_URI="..." TARGET_MONGODB_URI="..." npx -y tsx scripts/migrate_studio_db.ts
 *   ... add --apply to write.
 */
import mongoose, { type Connection } from 'mongoose';
import type { AnyBulkWriteOperation, Document, Filter } from 'mongodb';
import Lead from '@/models/Lead';
import ChatLog from '@/models/ChatLog';
import EmailOutbox from '@/models/EmailOutbox';
import EmailMessage from '@/models/EmailMessage';
import Notification from '@/models/Notification';
import CallLog from '@/models/CallLog';
import FollowUp from '@/models/FollowUp';
import User from '@/models/User';
import AppSetting from '@/models/AppSetting';
import FollowUpSettings from '@/models/FollowUpSettings';

const STUDIO = 'mps';
const BATCH = 500;

interface CopyPlan {
  name: string;
  collection: string;
  filter: Filter<Document>;
}

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Set ${name}`);
  return value;
}

const collectionOf = (model: { collection: { collectionName: string } }) => model.collection.collectionName;

/** Records stamped with the Studio brand. */
function brandPlans(): CopyPlan[] {
  return [Lead, ChatLog, EmailOutbox, EmailMessage, Notification].map((model) => ({
    name: model.modelName,
    collection: collectionOf(model),
    filter: { brand: STUDIO },
  }));
}

/** Records that hang off Studio leads/chats, plus users and global settings. */
async function linkedPlans(source: Connection): Promise<CopyPlan[]> {
  const [leadIds, chatIds] = await Promise.all([
    source.collection(collectionOf(Lead)).distinct('_id', { brand: STUDIO }),
    source.collection(collectionOf(ChatLog)).distinct('_id', { brand: STUDIO }),
  ]);
  return [
    { name: 'CallLog', collection: collectionOf(CallLog), filter: { leadId: { $in: leadIds } } },
    { name: 'FollowUp', collection: collectionOf(FollowUp), filter: { chatLogId: { $in: chatIds } } },
    { name: 'User', collection: collectionOf(User), filter: { brands: STUDIO } },
    { name: 'AppSetting', collection: collectionOf(AppSetting), filter: {} },
    { name: 'FollowUpSettings', collection: collectionOf(FollowUpSettings), filter: {} },
  ];
}

async function copyCollection(source: Connection, target: Connection, plan: CopyPlan): Promise<number> {
  const cursor = source.collection(plan.collection).find(plan.filter);
  const dest = target.collection(plan.collection);
  let ops: AnyBulkWriteOperation<Document>[] = [];
  let written = 0;
  for await (const doc of cursor) {
    ops.push({ replaceOne: { filter: { _id: doc._id }, replacement: doc, upsert: true } });
    if (ops.length < BATCH) continue;
    await dest.bulkWrite(ops, { ordered: false });
    written += ops.length;
    ops = [];
  }
  if (ops.length) await dest.bulkWrite(ops, { ordered: false });
  return written + ops.length;
}

async function main() {
  const apply = process.argv.includes('--apply');
  const sourceUri = requireEnv('SOURCE_MONGODB_URI');
  const targetUri = requireEnv('TARGET_MONGODB_URI');
  if (sourceUri === targetUri) throw new Error('Source and target are the same database');

  const source = await mongoose.createConnection(sourceUri).asPromise();
  const target = await mongoose.createConnection(targetUri).asPromise();
  console.log(`Source DB: ${source.name}   Target DB: ${target.name}`);

  const plans = [...brandPlans(), ...(await linkedPlans(source))];
  const counts = await Promise.all(plans.map((p) => source.collection(p.collection).countDocuments(p.filter)));
  plans.forEach((p, i) => console.log(`${p.name.padEnd(17)} ${String(counts[i]).padStart(6)}  (${p.collection})`));

  if (!apply) {
    console.log('Dry run. Re-run with --apply to copy.');
  } else {
    for (const plan of plans) {
      const n = await copyCollection(source, target, plan);
      console.log(`Copied ${plan.name}: ${n}`);
    }
  }
  await Promise.all([source.close(), target.close()]);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
