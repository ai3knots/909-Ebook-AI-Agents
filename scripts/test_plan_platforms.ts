/**
 * Kickstarter is Amazon only everywhere an author can read or hear it (live-chat prompts, proposal emails),
 * and the live chat asks the "Amazon only, or multiple platforms?" discovery question.
 * Usage: npx tsx scripts/test_plan_platforms.ts   (voice agents: scripts/sync_elevenlabs_plan_platforms.ts --dry-run)
 */
import { PLATFORM_REACH_QUESTION, PUBLISHING_PLANS } from '../src/lib/publishingPlans';
import { BASE_IDENTITY_NEW_LIVE, PUBLISHING_CATALOG_BLOCK } from '../src/chat_to_call/new_livechat/prompts/baseIdentity.prompt';
import { STAGE_DISCOVERY_PACING_PROMPT } from '../src/chat_to_call/new_livechat/prompts/discoveryPacing.prompt';
import { STAGE_PACKAGE_PITCH_PROMPT } from '../src/chat_to_call/new_livechat/prompts/packagePitch.prompt';
import { STAGE_CHILDREN_BOOK_PROMPT } from '../src/chat_to_call/new_livechat/prompts/childrenBook.prompt';

const MULTI_PLATFORM = /(?:5|five)\s+(?:major\s+)?platforms|ingramspark|barnes|kobo|walmart/i;

/** Text describing Kickstarter itself: from "Kickstarter" up to the next plan name on the same line. */
function kickstarterSegments(text: string): string[] {
  const out: string[] = [];
  for (const line of text.split('\n')) {
    for (const m of line.matchAll(/kick\s*start\w*/gi)) {
      // "Nationwide Plan: Everything in Kickstarter, plus 5 platforms" describes Nationwide, not Kickstarter.
      if (/nationwide|global/i.test(line.slice(0, m.index))) continue;
      const rest = line.slice(m.index! + m[0].length);
      const next = rest.search(/nationwide|global/i);
      out.push(next < 0 ? rest : rest.slice(0, next));
    }
  }
  return out;
}
const KICKSTARTER_MULTI = { test: (t: string) => kickstarterSegments(t).some((s) => MULTI_PLATFORM.test(s.replace(/never say it includes[^.]*\./i, ''))) };
const TEXTS: Record<string, string> = {
  'chat base identity': BASE_IDENTITY_NEW_LIVE,
  'chat plan catalog': PUBLISHING_CATALOG_BLOCK,
  'chat discovery prompt': STAGE_DISCOVERY_PACING_PROMPT,
  'chat pricing prompt': STAGE_PACKAGE_PITCH_PROMPT,
  "chat children's book prompt": STAGE_CHILDREN_BOOK_PROMPT,
  'Kickstarter email features': PUBLISHING_PLANS.kickstarter.features.join('\n'),
};

const checks: Array<[string, boolean]> = [];
for (const [name, text] of Object.entries(TEXTS)) checks.push([`${name}: no Kickstarter with 5 platforms`, !KICKSTARTER_MULTI.test(text)]);
checks.push(['Kickstarter email lists Amazon only', PUBLISHING_PLANS.kickstarter.features.some((f) => /amazon only/i.test(f))]);
checks.push(['Nationwide email still lists 5 platforms', PUBLISHING_PLANS.nationwide.features.some((f) => /5 major platforms/i.test(f))]);
checks.push(['Chat catalog says Kickstarter is Amazon only', /Kickstarter Plan: Publication on Amazon only/.test(PUBLISHING_CATALOG_BLOCK)]);
checks.push(['Chat discovery prompt asks the platform question', STAGE_DISCOVERY_PACING_PROMPT.includes(PLATFORM_REACH_QUESTION)]);
const OLD_Q = /What are your main publishing goals for your book\?/;
const withoutBan = (t: string) => t.replace(/NEVER ask "What are your main publishing goals for your book\?"/g, '');
checks.push(['Chat never asks the old goals question (only bans it)', !OLD_Q.test(withoutBan(STAGE_DISCOVERY_PACING_PROMPT + BASE_IDENTITY_NEW_LIVE))]);
checks.push(['Chat explicitly bans the old goals question', /NEVER ask "What are your main publishing goals/.test(STAGE_DISCOVERY_PACING_PROMPT)]);
checks.push(['Platform question uses the new wording', PLATFORM_REACH_QUESTION === 'Do you want to publish your book on Amazon only, or on multiple platforms?']);

let failed = 0;
for (const [label, ok] of checks) {
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}`);
}
console.log(`\n${checks.length - failed}/${checks.length} passed`);
process.exit(failed ? 1 : 0);
