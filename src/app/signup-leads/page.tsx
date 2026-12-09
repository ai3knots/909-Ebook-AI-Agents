import { Metadata } from 'next';
import connectDB from '@/lib/mongodb';
import Lead from '@/models/Lead';
import ChatLogModel from '@/models/ChatLog';
import { brandFilter, normalizePhoneDigits } from '@/lib/shared';
import { getActiveBrand } from '@/lib/activeBrand';
import { hasRealChatMessages } from '@/lib/callGreetingBuilder';
import SignUpLeadsClient from './SignUpLeadsClient';
import { getSignupPpcStats } from '@/services/lead/signupRecovery.service';

export const metadata: Metadata = {
  title: 'Sign Up Leads | Ebook Agent',
  description: 'Website contact and sign-up form leads with AI Voice Call integration.',
};

export const dynamic = 'force-dynamic';

export default async function SignUpLeadsPage() {
  await connectDB();

  const [rawLeads, ppcStats] = await Promise.all([
    Lead.find({
      ...brandFilter(await getActiveBrand()),
      $or: [{ leadSource: 'signup_form' }, { source: 'Website Sign Up' }],
    })
      .sort({ createdAt: -1 })
      .lean(),
    getSignupPpcStats(),
  ]);

  // Single batched ChatLog lookup (zero N+1) to detect which Sign Up Leads already chatted
  const leadIds = rawLeads.map((l: any) => l._id);
  const emails = Array.from(
    new Set(
      rawLeads
        .map((l: any) => String(l.email || '').trim().toLowerCase())
        .filter((e) => e.includes('@'))
    )
  );

  const orClauses: any[] = [];
  if (leadIds.length > 0) orClauses.push({ leadId: { $in: leadIds } });
  if (emails.length > 0) {
    orClauses.push({
      'rawWebhookPayload.visitor.email': {
        $in: emails.map((e) => new RegExp(`^${e.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i')),
      },
    });
  }

  const matchedChats =
    orClauses.length > 0
      ? await ChatLogModel.find({ $or: orClauses })
          .select('leadId messages rawWebhookPayload.visitor.phone rawWebhookPayload.visitor.email')
          .lean()
      : [];

  const chatByLeadId = new Map<string, number>();
  const chatByEmail = new Map<string, number>();
  const chatByPhone7 = new Map<string, number>();

  for (const c of matchedChats as any[]) {
    if (!hasRealChatMessages(c)) continue;
    const realTurns = (c.messages || []).filter(
      (m: any) =>
        m &&
        m.role !== 'system' &&
        String(m.content || m.text || '').trim() &&
        !String(m.content || m.text || '').startsWith('📞 Automated Outbound Call') &&
        !String(m.content || m.text || '').startsWith('[SYSTEM_EVENT')
    ).length;

    if (c.leadId) {
      const k = String(c.leadId);
      chatByLeadId.set(k, Math.max(chatByLeadId.get(k) || 0, realTurns));
    }
    const vEmail = String(c.rawWebhookPayload?.visitor?.email || '').trim().toLowerCase();
    if (vEmail) {
      chatByEmail.set(vEmail, Math.max(chatByEmail.get(vEmail) || 0, realTurns));
    }
    const vPhone7 = normalizePhoneDigits(c.rawWebhookPayload?.visitor?.phone || '').slice(-7);
    if (vPhone7) {
      chatByPhone7.set(vPhone7, Math.max(chatByPhone7.get(vPhone7) || 0, realTurns));
    }
  }

  const enrichedLeads = rawLeads.map((l: any) => {
    const idKey = String(l._id);
    const emailKey = String(l.email || '').trim().toLowerCase();
    const phone7 = normalizePhoneDigits(l.phoneNumber || '').slice(-7);
    const priorChatTurns =
      chatByLeadId.get(idKey) ||
      (emailKey ? chatByEmail.get(emailKey) : 0) ||
      (phone7 ? chatByPhone7.get(phone7) : 0) ||
      0;

    return {
      ...l,
      hasPriorChat: priorChatTurns > 0,
      priorChatTurns,
    };
  });

  const serializedLeads = JSON.parse(JSON.stringify(enrichedLeads));

  return <SignUpLeadsClient initialLeads={serializedLeads} ppcStats={ppcStats} />;
}
