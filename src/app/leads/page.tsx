import { getFilteredLeads } from "@/actions/lead.actions";
import { getCurrentAgentId } from "@/actions/agent.actions";
import LeadsDirectoryClient from "./LeadsDirectoryClient";

export const dynamic = "force-dynamic";

export default async function LeadsPage() {
  const [initialData, currentAgentId] = await Promise.all([
    getFilteredLeads({ page: 1, pageSize: 20 }),
    getCurrentAgentId(),
  ]);

  return (
    <LeadsDirectoryClient
      initialLeads={initialData.leads}
      initialTotalCount={initialData.totalCount}
      initialPage={initialData.page}
      initialPageSize={initialData.pageSize}
      initialTotalPages={initialData.totalPages}
      currentAgentId={currentAgentId || ""}
    />
  );
}
