import { getFollowUpSettings } from "@/lib/followUp/config";
import { listFollowUpDrafts, listStopRequestedChats, type DraftView, type BlockedChatView } from "@/lib/followUp/drafts";
import {
  listCompletedFollowUpsAction,
  listScheduledCallsAction,
  type CompletedFollowUpView,
  type ScheduledCallView,
} from "@/actions/followUp.actions";
import { getEmailApprovalSettingAction } from "@/actions/followUpEmail.actions";
import FollowUpsClient from "./FollowUpsClient";

export const dynamic = "force-dynamic";

export default async function FollowUpsPage({
  searchParams,
}: {
  searchParams?: Promise<{ tab?: string }>;
}) {
  const sp = (await searchParams) || {};
  const initialTab =
    sp.tab === "call" || sp.tab === "completed" || sp.tab === "chat" ? sp.tab : "chat";
  const settings = await getFollowUpSettings();

  let actionable: DraftView[] = [];
  let dryRun: DraftView[] = [];
  let blocked: BlockedChatView[] = [];
  let scheduledCalls: ScheduledCallView[] = [];
  let completedFollowUps: CompletedFollowUpView[] = [];
  let emailHumanApprovalRequired = true;
  let loadError: string | null = null;

  try {
    const [draftsRes, blockedRes, callsRes, completedRes, emailSettingRes] = await Promise.all([
      listFollowUpDrafts(),
      listStopRequestedChats(),
      listScheduledCallsAction(),
      listCompletedFollowUpsAction(),
      getEmailApprovalSettingAction(),
    ]);

    actionable = draftsRes.actionable;
    dryRun = draftsRes.dryRun;
    blocked = blockedRes;
    scheduledCalls = callsRes;
    completedFollowUps = completedRes;
    emailHumanApprovalRequired = emailSettingRes.emailHumanApprovalRequired;
  } catch (error: unknown) {
    console.error("Error loading follow-up data:", error);
    loadError = error instanceof Error ? error.message : "Failed to load follow-up records";
  }

  return (
    <FollowUpsClient
      settings={settings}
      actionableDrafts={actionable}
      dryRunDrafts={dryRun}
      blockedChats={blocked}
      scheduledCalls={scheduledCalls}
      completedFollowUps={completedFollowUps}
      initialEmailApprovalRequired={emailHumanApprovalRequired}
      initialTab={initialTab}
      loadError={loadError}
    />
  );
}
