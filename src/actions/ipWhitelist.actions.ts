"use server";

import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { getSessionUser } from "@/lib/auth";
import {
  extractRequestClientIp,
  getIpWhitelistConfig,
  isIpAllowedByList,
  isValidIpOrCidr,
  normalizeIpAddress,
  saveIpWhitelistConfig,
  type IpWhitelistConfig,
} from "@/lib/ipWhitelist";

export interface IpWhitelistPageState {
  enabled: boolean;
  allowedIps: Array<{ ip: string; label?: string; addedAt: string }>;
  currentClientIp: string;
  currentIpAllowed: boolean;
}

async function requireAdmin() {
  const user = await getSessionUser();
  return user ? { email: user.email } : null;
}

/**
 * Loads current IP whitelist configuration and the admin's detected IP for `/ip`.
 */
export async function getIpWhitelistStateAction(): Promise<IpWhitelistPageState> {
  const admin = await requireAdmin();
  if (!admin) {
    return { enabled: false, allowedIps: [], currentClientIp: "", currentIpAllowed: false };
  }

  const [config, hdrs] = await Promise.all([getIpWhitelistConfig(), headers()]);
  const currentClientIp = extractRequestClientIp(hdrs as unknown as Headers);
  return {
    enabled: config.enabled,
    allowedIps: config.allowedIps,
    currentClientIp,
    currentIpAllowed: currentClientIp ? isIpAllowedByList(currentClientIp, config.allowedIps) : true,
  };
}

/**
 * Adds one or more IP/CIDR entries to the CRM IP whitelist.
 */
export async function addWhitelistedIpAction(
  rawIpInput: string,
  label?: string
): Promise<{ success: boolean; error?: string; state?: IpWhitelistConfig }> {
  const admin = await requireAdmin();
  if (!admin) return { success: false, error: "Not authorized." };

  const tokens = (rawIpInput || "")
    .split(/[\s,;]+/)
    .map((t) => t.trim())
    .filter(Boolean);

  if (tokens.length === 0) {
    return { success: false, error: "Please enter an IP address or CIDR (e.g. 203.0.113.10)." };
  }

  for (const token of tokens) {
    if (!isValidIpOrCidr(token)) {
      return { success: false, error: `Invalid IP or CIDR format: "${token}"` };
    }
  }

  const current = await getIpWhitelistConfig();
  const nextList = [...current.allowedIps];
  const nowIso = new Date().toISOString();
  const cleanLabel = (label || "").trim();

  for (const token of tokens) {
    const normalized = normalizeIpAddress(token);
    if (!nextList.some((e) => normalizeIpAddress(e.ip) === normalized)) {
      nextList.push({
        ip: normalized,
        label: cleanLabel || undefined,
        addedAt: nowIso,
      });
    }
  }

  const saved = await saveIpWhitelistConfig({
    enabled: current.enabled,
    allowedIps: nextList,
  });
  revalidatePath("/ip");
  return { success: true, state: saved };
}

/**
 * Removes an IP/CIDR entry from the whitelist (blocks removing the final IP while enabled).
 */
export async function removeWhitelistedIpAction(
  ipToRemove: string
): Promise<{ success: boolean; error?: string; state?: IpWhitelistConfig }> {
  const admin = await requireAdmin();
  if (!admin) return { success: false, error: "Not authorized." };

  const norm = normalizeIpAddress(ipToRemove);
  const current = await getIpWhitelistConfig();
  const nextList = current.allowedIps.filter((e) => normalizeIpAddress(e.ip) !== norm);

  if (current.enabled && nextList.length === 0) {
    return {
      success: false,
      error: "Cannot remove the last IP while IP Whitelisting is active. Disable protection first or add another IP.",
    };
  }

  const saved = await saveIpWhitelistConfig({
    enabled: current.enabled,
    allowedIps: nextList,
  });
  revalidatePath("/ip");
  return { success: true, state: saved };
}

/**
 * Toggles IP whitelisting on or off, ensuring the current admin's IP is allowed before enabling.
 */
export async function toggleIpWhitelistAction(
  nextEnabled: boolean,
  autoIncludeCurrentIp = false
): Promise<{ success: boolean; error?: string; state?: IpWhitelistConfig }> {
  const admin = await requireAdmin();
  if (!admin) return { success: false, error: "Not authorized." };

  const [current, hdrs] = await Promise.all([getIpWhitelistConfig(), headers()]);
  const currentClientIp = extractRequestClientIp(hdrs as unknown as Headers);
  const nextList = [...current.allowedIps];

  if (nextEnabled && autoIncludeCurrentIp && currentClientIp) {
    if (!isIpAllowedByList(currentClientIp, nextList)) {
      nextList.push({
        ip: currentClientIp,
        label: "Admin Auto-Added",
        addedAt: new Date().toISOString(),
      });
    }
  }

  if (nextEnabled) {
    if (nextList.length === 0) {
      return {
        success: false,
        error: "Add at least one allowed IP address before enabling IP Whitelisting.",
      };
    }
    if (currentClientIp && !isIpAllowedByList(currentClientIp, nextList)) {
      return {
        success: false,
        error: `Your current IP (${currentClientIp}) is not in the whitelist yet. Add it first so you don't lock yourself out.`,
      };
    }
  }

  const saved = await saveIpWhitelistConfig({
    enabled: nextEnabled,
    allowedIps: nextList,
  });
  revalidatePath("/ip");
  return { success: true, state: saved };
}

