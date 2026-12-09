/**
 * Per-test tool answers for simulations: scenarios name tools, ElevenLabs wants tool ids. Only the tools of
 * the agent under test are considered, so a scenario can never mock someone else's tool by accident.
 */
type Fetcher = (endpoint: string) => Promise<{ data: any }>;

export type ToolMocks = Record<string, unknown>;

async function agentToolIds(fetcher: Fetcher, agentId: string): Promise<string[]> {
  const agent = await fetcher(`/v1/convai/agents/${agentId}`);
  const ids = new Set<string>(agent.data?.conversation_config?.agent?.prompt?.tool_ids || []);
  for (const node of Object.values(agent.data?.workflow?.nodes || {}) as any[]) for (const id of node.additional_tool_ids || []) ids.add(id);
  return Array.from(ids);
}

export async function resolveToolMockOverrides(fetcher: Fetcher, agentId: string, mocks: ToolMocks) {
  const ids = await agentToolIds(fetcher, agentId);
  const tools = await Promise.all(ids.map(async (id) => ({ id, name: (await fetcher(`/v1/convai/tools/${id}`)).data?.tool_config?.name })));
  return Object.fromEntries(
    Object.entries(mocks).map(([name, result]) => {
      const tool = tools.find((t) => t.name === name);
      if (!tool) throw new Error(`Mocked tool ${name} is not on agent ${agentId}.`);
      return [tool.id, [{ parameter_conditions: [], mock_result: JSON.stringify(result), is_error: false }]];
    })
  );
}
