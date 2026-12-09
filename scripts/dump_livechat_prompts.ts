/**
 * Dumps the assembled new_livechat stage system prompts (persona header + base identity + stage body,
 * WITHOUT the dynamic [LIVE SESSION STATE] block) for a fixed set of advisor contexts, so prompt
 * refactors can be diffed byte-for-byte.
 *
 * Usage: npx tsx scripts/dump_livechat_prompts.ts <outDir>
 */
import fs from 'fs';
import path from 'path';

const OUT_DIR = process.argv[2];
if (!OUT_DIR) {
  console.error('Usage: npx tsx scripts/dump_livechat_prompts.ts <outDir>');
  process.exit(1);
}

const CONTEXTS = [
  { id: 'default', advisorName: 'Alex', outboundPhoneNumber: '+14704878977', email: 'advisor.default@example.com' },
  { id: 'custom', advisorName: 'Sarah', outboundPhoneNumber: '+12125550142', email: 'sarah.custom@example.com' },
] as const;

const TRACKS = [null, 'PUBLISHING', 'GHOSTWRITING', 'AUDIOBOOK', 'MARKETING_DISTRIBUTION'] as const;

async function main() {
  process.env.ADVISOR_PHONE = '';
  const stageNodes: any = await import('@/chat_to_call/new_livechat/graph/stageNodes');
  const prompts: any = await import('@/chat_to_call/new_livechat/prompts');

  const bodies: Record<string, string> = {
    DISCOVERY_PACING: prompts.STAGE_DISCOVERY_PACING_PROMPT,
    GHOSTWRITING: prompts.STAGE_GHOSTWRITING_PROMPT,
    AUDIOBOOK: prompts.STAGE_AUDIOBOOK_PROMPT,
    MARKETING: prompts.STAGE_MARKETING_PROMPT,
    CHILDREN_BOOK: prompts.STAGE_CHILDREN_BOOK_PROMPT,
    CONTACT_CAPTURE: prompts.STAGE_CONTACT_CAPTURE_PROMPT,
    CALL_SCHEDULING: prompts.STAGE_CALL_SCHEDULING_PROMPT,
  };
  for (const track of TRACKS) {
    bodies[`PACKAGE_PITCH__${track ?? 'NONE'}`] = prompts.buildPackagePitchPrompt(track);
    bodies[`OBJECTION__${track ?? 'NONE'}`] = prompts.buildObjectionHandlingPrompt({ serviceTrack: track, lastUserText: '' });
  }
  bodies['OBJECTION__ALL_KEYWORDS'] = prompts.buildObjectionHandlingPrompt({
    serviceTrack: null,
    lastUserText: 'ghostwriting distribution audiobook',
  });

  fs.mkdirSync(OUT_DIR, { recursive: true });
  let total = 0;
  for (const ctx of CONTEXTS) {
    process.env.Email = ctx.email;
    const config = { advisorName: ctx.advisorName, outboundPhoneNumber: ctx.outboundPhoneNumber };
    for (const [key, body] of Object.entries(bodies)) {
      const assembled: string = prompts.assembleStagePrompt(body, stageNodes.buildStagePromptContext(config));
      fs.writeFileSync(path.join(OUT_DIR, `${ctx.id}__${key}.txt`), assembled, 'utf8');
      total++;
    }
  }
  console.log(`Wrote ${total} prompt dumps to ${OUT_DIR}`);
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
