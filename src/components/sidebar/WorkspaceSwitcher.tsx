"use client";

import { useState } from "react";
import toast from "react-hot-toast";
import { getBrand, type BrandKey } from "@/lib/brands";

export interface WorkspaceInfo {
  /** Brand whose data the dashboard shows. */
  active: BrandKey;
  /** Brands this user may switch to. */
  allowed: BrandKey[];
}

async function switchWorkspace(brand: BrandKey): Promise<string> {
  const res = await fetch("/api/auth/active-brand", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ brand }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.error || "Could not switch workspace");
  return typeof data.home === "string" ? data.home : "/";
}

/**
 * Shows which brand's dashboard is open. Users with access to more than one brand can switch;
 * the page reloads fully so every server-rendered list picks up the new workspace.
 */
export default function WorkspaceSwitcher({ workspace }: { workspace: WorkspaceInfo }) {
  const [busy, setBusy] = useState(false);
  const active = getBrand(workspace.active);
  const canSwitch = workspace.allowed.length > 1;

  const onSelect = async (brand: BrandKey) => {
    if (brand === workspace.active || busy) return;
    setBusy(true);
    try {
      window.location.href = await switchWorkspace(brand);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not switch workspace");
      setBusy(false);
    }
  };

  return (
    <div className="mx-3 mb-2 rounded-xl border border-slate-800 bg-slate-900/60 px-3 py-2.5">
      <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Workspace</p>
      {canSwitch ? (
        <select
          value={workspace.active}
          disabled={busy}
          onChange={(e) => onSelect(e.target.value as BrandKey)}
          className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-2 py-1.5 text-sm font-semibold text-white focus:outline-none focus:ring-2 focus:ring-amber-500 disabled:opacity-60"
          aria-label="Switch workspace"
        >
          {workspace.allowed.map((key) => (
            <option key={key} value={key}>
              {getBrand(key).company.displayName}
            </option>
          ))}
        </select>
      ) : (
        <p className="mt-0.5 text-sm font-semibold text-white">{active.company.displayName}</p>
      )}
    </div>
  );
}
