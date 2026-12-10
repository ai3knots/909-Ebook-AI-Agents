/**
 * Copies Studio's data from the shared MPH database into Studio's own database.
 * Reads the source only; never writes to it. Safe to re-run (history sync):
 *   - a record missing in Studio's DB is added;
 *   - a record already there is replaced only when the source copy is newer (updatedAt),
 *     so changes made in the Studio app are never overwritten by an older copy;
 *   - users are only added, never replaced (passwords made in the Studio app stay);
 *   - app-wide settings are copied only with --with-settings (they would overwrite the Studio
 *     app's own settings, e.g. the chat follow-ups).
 *
 * Copies:
 *   - brand-scoped records with brand 'mps' (leads, chats, emails, notifications)
 *   - call logs of those leads, follow-ups of those chats
 *   - users granted the 'mps' brand
 *   - (--with-settings) AppSetting, FollowUpSettings
 *
 * Usage (dry run by default: shows what would be added / updated / kept):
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

/** newer: add missing, replace when the source is newer. insertOnly: add missing only. overwrite: always replace. */
type CopyMode = 'newer' | 'insertOnly' | 'overwrite';

interface CopyPlan {
  name: string;
  collection: string;
  filter: Filter<Document>;
  mode: CopyMode;
}

interface CopyStats {
  added: number;
  updated: number;
  kept: number;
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
    mode: 'newer' as const,
  }));
}

/** Records that hang off Studio leads/chats, plus users and (optionally) global settings. */
async function linkedPlans(source: Connection, withSettings: boolean): Promise<CopyPlan[]> {
  const [leadIds, chatIds] = await Promise.all([
    source.collection(collectionOf(Lead)).distinct('_id', { brand: STUDIO }),
    source.collection(collectionOf(ChatLog)).distinct('_id', { brand: STUDIO }),
  ]);
  const plans: CopyPlan[] = [
    { name: 'CallLog', collection: collectionOf(CallLog), filter: { leadId: { $in: leadIds } }, mode: 'newer' },
    { name: 'FollowUp', collection: collectionOf(FollowUp), filter: { chatLogId: { $in: chatIds } }, mode: 'newer' },
    { name: 'User', collection: collectionOf(User), filter: { brands: STUDIO }, mode: 'insertOnly' },
  ];
  if (withSettings) {
    plans.push(
      { name: 'AppSetting', collection: collectionOf(AppSetting), filter: {}, mode: 'overwrite' },
      { name: 'FollowUpSettings', collection: collectionOf(FollowUpSettings), filter: {}, mode: 'overwrite' }
    );
  }
  return plans;
}

function timeOf(value: unknown): number {
  const t = value instanceof Date ? value.getTime() : typeof value === 'string' ? Date.parse(value) : NaN;
  return Number.isNaN(t) ? 0 : t;
}

/** Decides per source doc: add, update or keep, from the target's existing updatedAt. */
function decide(doc: Document, existing: Map<string, number>, mode: CopyMode): keyof CopyStats {
  const key = String(doc._id);
  if (!existing.has(key)) return 'added';
  if (mode === 'insertOnly') return 'kept';
  if (mode === 'overwrite') return 'updated';
  return timeOf(doc.updatedAt) > (existing.get(key) ?? 0) ? 'updated' : 'kept';
}

async function processBatch(
  docs: Document[],
  target: Connection,
  plan: CopyPlan,
  apply: boolean,
  stats: CopyStats
) {
  const dest = target.collection(plan.collection);
  const found = await dest
    .find({ _id: { $in: docs.map((d) => d._id) } }, { projection: { updatedAt: 1 } })
    .toArray();
  const existing = new Map(found.map((d) => [String(d._id), timeOf(d.updatedAt)]));

  const ops: AnyBulkWriteOperation<Document>[] = [];
  for (const doc of docs) {
    const action = decide(doc, existing, plan.mode);
    stats[action] += 1;
    if (action !== 'kept') ops.push({ replaceOne: { filter: { _id: doc._id }, replacement: doc, upsert: true } });
  }
  if (apply && ops.length) await dest.bulkWrite(ops, { ordered: false });
}

async function copyCollection(source: Connection, target: Connection, plan: CopyPlan, apply: boolean): Promise<CopyStats> {
  const stats: CopyStats = { added: 0, updated: 0, kept: 0 };
  let batch: Document[] = [];
  for await (const doc of source.collection(plan.collection).find(plan.filter)) {
    batch.push(doc);
    if (batch.length < BATCH) continue;
    await processBatch(batch, target, plan, apply, stats);
    batch = [];
  }
  if (batch.length) await processBatch(batch, target, plan, apply, stats);
  return stats;
}

async function main() {
  const apply = process.argv.includes('--apply');
  const withSettings = process.argv.includes('--with-settings');
  const sourceUri = requireEnv('SOURCE_MONGODB_URI');
  const targetUri = requireEnv('TARGET_MONGODB_URI');
  if (sourceUri === targetUri) throw new Error('Source and target are the same database');

  const source = await mongoose.createConnection(sourceUri).asPromise();
  const target = await mongoose.createConnection(targetUri).asPromise();
  console.log(`Source DB: ${source.name}   Target DB: ${target.name}   ${apply ? 'APPLY' : 'DRY RUN'}`);
  if (!withSettings) console.log('Settings are skipped (add --with-settings to overwrite them).');

  const plans = [...brandPlans(), ...(await linkedPlans(source, withSettings))];
  for (const plan of plans) {
    const s = await copyCollection(source, target, plan, apply);
    console.log(`${plan.name.padEnd(17)} add ${String(s.added).padStart(5)}  update ${String(s.updated).padStart(5)}  keep ${String(s.kept).padStart(5)}`);
  }
  if (!apply) console.log('Dry run: nothing written. Re-run with --apply to copy.');
  await Promise.all([source.close(), target.close()]);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
