/**
 * Puts the code's default chat sequence (opening bubble, pre- and post-interaction follow-ups) into the
 * database setting `new_live_chat_runtime_config.liveChatSequenceConfig`. That stored setting
 * overrides the code defaults, and the one copied from MPH still holds MPH's wording.
 * Only the sequence is touched; the interacted delay already stored is kept.
 *
 * Usage (dry run by default: prints before/after):
 *   npx tsx --env-file=.env scripts/set_studio_chat_sequence.ts
 *   npx tsx --env-file=.env scripts/set_studio_chat_sequence.ts --apply
 */
import connectDB from '@/lib/db/mongodb';
import AppSetting from '@/models/AppSetting';
import { DEFAULT_LIVE_CHAT_SEQUENCE_CONFIG } from '@/lib/liveChatSequenceConfig';

const KEY = 'new_live_chat_runtime_config';

async function main() {
  const apply = process.argv.includes('--apply');
  await connectDB();

  const doc = (await AppSetting.findOne({ key: KEY }).lean()) as Record<string, any> | null;
  if (!doc) throw new Error(`No ${KEY} setting found: nothing to update.`);

  const stored = doc.liveChatSequenceConfig || {};
  const next = {
    ...DEFAULT_LIVE_CHAT_SEQUENCE_CONFIG,
    interactedDelaySeconds:
      typeof stored.interactedDelaySeconds === 'number'
        ? stored.interactedDelaySeconds
        : DEFAULT_LIVE_CHAT_SEQUENCE_CONFIG.interactedDelaySeconds,
    maxSilenceCheckIns:
      typeof stored.maxSilenceCheckIns === 'number'
        ? stored.maxSilenceCheckIns
        : DEFAULT_LIVE_CHAT_SEQUENCE_CONFIG.maxSilenceCheckIns,
  };

  console.log('BEFORE:', JSON.stringify(stored, null, 2));
  console.log('AFTER :', JSON.stringify(next, null, 2));

  if (!apply) {
    console.log('Dry run. Re-run with --apply to write.');
    process.exit(0);
  }

  await AppSetting.updateOne(
    { key: KEY },
    { $set: { liveChatSequenceConfig: next, liveChatInactivitySeconds: next.postInteractionInactivitySeconds, updatedAt: new Date() } }
  );
  console.log('Updated. The server caches this setting for up to 15 seconds.');
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
