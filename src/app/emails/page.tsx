import { Metadata } from 'next';
import EmailCenterClient from './EmailCenterClient';
import { getEmailsAction } from '@/actions/emailCenter.actions';
import { getImapConfig } from '@/lib/emailConfig';
import { resolveAdvisorContactConfig } from '@/services/chat/chatFollowUpEmail.service';

export const metadata: Metadata = {
  title: 'Email Center | Ebook Agent',
  description: 'Manage incoming author replies, sent communications, and email drafts.',
};

export const dynamic = 'force-dynamic';

export default async function EmailsPage() {
  const [result, contactConfig] = await Promise.all([
    getEmailsAction({ tab: 'inbox', limit: 50 }),
    resolveAdvisorContactConfig('live'),
  ]);
  const imapConfig = getImapConfig();

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      <EmailCenterClient
        initialTab="inbox"
        initialItems={result.items}
        initialCounts={result.counts}
        connectedMailbox={contactConfig.advisorEmail || imapConfig.user}
      />
    </div>
  );
}

