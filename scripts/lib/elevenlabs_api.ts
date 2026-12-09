import fs from 'fs';
import path from 'path';

/** Shared helpers for the ElevenLabs sync scripts. */
export function loadEnv() {
  for (const file of ['.env.local', '.env']) {
    const filePath = path.resolve(file);
    if (!fs.existsSync(filePath)) continue;
    for (const line of fs.readFileSync(filePath, 'utf8').split(/\r?\n/)) {
      const t = line.trim();
      if (!t || t.startsWith('#') || !t.includes('=')) continue;
      const i = t.indexOf('=');
      const key = t.slice(0, i).trim();
      if (!process.env[key]) process.env[key] = t.slice(i + 1).trim().replace(/^['"]|['"]$/g, '');
    }
  }
  if (!process.env.ELEVENLABS_API_KEY) throw new Error('ELEVENLABS_API_KEY missing');
}

export async function el(endpoint: string, init?: RequestInit) {
  const res = await fetch(`https://api.elevenlabs.io${endpoint}`, {
    ...init,
    headers: { 'xi-api-key': process.env.ELEVENLABS_API_KEY!, 'Content-Type': 'application/json' },
  });
  const raw = await res.text();
  let data: any = null;
  try { data = raw ? JSON.parse(raw) : null; } catch { data = { raw }; }
  return { ok: res.ok, status: res.status, data, raw };
}

/** Drops expanded tool objects that conflict with tool_ids so a full agent PATCH is accepted. */
export function prepareAgentForPatch(agent: any) {
  const workflow = structuredClone(agent.workflow);
  const conversationConfig = structuredClone(agent.conversation_config);
  if (Array.isArray(conversationConfig.agent?.prompt?.tool_ids)) delete conversationConfig.agent.prompt.tools;
  for (const node of Object.values(workflow.nodes || {}) as any[]) {
    const p = node?.conversation_config?.agent?.prompt;
    if (p && 'tools' in p && Array.isArray(p.tool_ids)) delete p.tools;
  }
  return { workflow, conversationConfig };
}
