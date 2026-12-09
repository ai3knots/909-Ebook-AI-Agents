/**
 * Puts leads the bot already gave up on into the Sales Queue (3 × SIP 603 or 5 unconnected calls
 * in a row). Dry run by default: lists the leads and changes nothing.
 *
 *   npx tsx --env-file=.env scripts/backfill_sales_handoff.ts            # dry run, last 90 days
 *   npx tsx --env-file=.env scripts/backfill_sales_handoff.ts --days 30
 *   npx tsx --env-file=.env scripts/backfill_sales_handoff.ts --apply    # flag them
 */
import connectDB from '../src/lib/mongodb';
import LeadModel from '../src/models/Lead';
import CallLogModel from '../src/models/CallLog';
import { getAuthorName } from '../src/lib/shared';
import { brandsWithCapabilityFilter } from '../src/lib/shared/brandFilter';
import { decideHandoff, isHandedOff, markBotDone, type HandoffLead } from '../src/services/handoff/salesHandoff.service';

const apply = process.argv.includes('--apply');
const daysArg = process.argv.indexOf('--days');
const days = daysArg > -1 ? Number(process.argv[daysArg + 1]) || 90 : 90;

async function candidateLeads() {
  const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
  const leadIds = await CallLogModel.distinct('leadId', { createdAt: { $gte: since } });
  return LeadModel.find({
    _id: { $in: leadIds },
    ...brandsWithCapabilityFilter('aiOutboundCall'),
    leadStanding: { $nin: ['dead', 'closed'] },
    status: { $ne: 'not_interested' },
  } as Record<string, unknown>).lean();
}

async function main() {
  await connectDB();
  const leads = await candidateLeads();
  const rows: string[] = [];
  let flagged = 0;

  for (const lead of leads as unknown as HandoffLead[]) {
    if (isHandedOff(lead)) continue;
    const decision = await decideHandoff(lead);
    if (!decision.reason) continue;
    flagged++;
    rows.push(
      `${decision.reason.padEnd(20)} ${getAuthorName(lead).padEnd(28)} ${String(lead.phoneNumber || '').padEnd(16)} ` +
        `unconnected=${decision.unconnectedStreak} 603=${decision.sip603Streak}  ${decision.lastFailure.slice(0, 70)}`
    );
    if (apply) await markBotDone(lead, { ...decision, reason: decision.reason });
  }

  rows.sort();
  console.log(rows.join('\n') || '(none)');
  console.log(`\n${leads.length} leads called in the last ${days} days checked; ${flagged} ${apply ? 'moved to the Sales Queue' : 'would move (dry run, nothing changed)'}.`);
  process.exit(0);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
