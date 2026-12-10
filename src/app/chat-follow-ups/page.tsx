import { getActiveBrand } from '@/lib/activeBrand';
import { getBrand } from '@/lib/brands';
import { brandAdvisorName } from '@/lib/brands/advisor';
import StaticMessagesAndDelaySettingsCard from '@/components/live-chat/StaticMessagesAndDelaySettingsCard';

export const dynamic = 'force-dynamic';

export const metadata = { title: 'Chat Follow-ups' };

/** Edit the chat's opening message and the follow-ups sent while a visitor is quiet. */
export default async function ChatFollowUpsPage() {
  const brand = await getActiveBrand();
  return (
    <div className="max-w-5xl mx-auto p-4 sm:p-6 space-y-4">
      <div>
        <h1 className="text-xl font-black text-slate-900">Chat Follow-ups</h1>
        <p className="text-sm text-slate-500">
          What the website chat sends on its own: the greeting, the nudges before the visitor replies, and the
          check-ins when they go quiet. Changes reach open chats within a few seconds.
        </p>
      </div>
      <StaticMessagesAndDelaySettingsCard
        mode="standalone"
        theme="light"
        advisorName={brandAdvisorName(getBrand(brand))}
      />
    </div>
  );
}
