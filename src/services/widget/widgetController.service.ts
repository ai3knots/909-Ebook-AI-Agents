import fs from 'fs';
import os from 'os';
import path from 'path';
import connectDB from '@/lib/mongodb';
import AppSettingModel from '@/models/AppSetting';
import { fail, ok, type ActionResult } from '@/lib/shared';
import {
  DEFAULT_WIDGET_CONTROLLER_CONFIG,
  normalizeWidgetControllerConfig,
  WIDGET_CONTROLLER_CONFIG_KEY,
  type WidgetControllerConfig,
  type WidgetControllerUpdateInput,
} from '@/lib/widgetControllerConfig';

const FAST_DB_TIMEOUT_MS = 1_200;
const DISK_SNAPSHOT_PATH = path.join(os.tmpdir(), 'mph-widget-controller-cache.json');

declare global {
  // eslint-disable-next-line no-var
  var __widgetControllerLastKnownGood: WidgetControllerConfig | undefined;
  // eslint-disable-next-line no-var
  var __widgetControllerInFlight: Promise<WidgetControllerConfig> | undefined;
}

function readDiskSnapshot(): WidgetControllerConfig | null {
  try {
    if (!fs.existsSync(DISK_SNAPSHOT_PATH)) return null;
    const raw = fs.readFileSync(DISK_SNAPSHOT_PATH, 'utf8');
    if (!raw.trim()) return null;
    return normalizeWidgetControllerConfig(JSON.parse(raw));
  } catch {
    return null;
  }
}

function writeDiskSnapshot(config: WidgetControllerConfig): void {
  try {
    fs.writeFileSync(DISK_SNAPSHOT_PATH, JSON.stringify(config), 'utf8');
  } catch {
    // Non-fatal in read-only serverless filesystems; RAM + MongoDB remain authoritative
  }
}

function getFallbackConfig(): WidgetControllerConfig {
  if (globalThis.__widgetControllerLastKnownGood) {
    return globalThis.__widgetControllerLastKnownGood;
  }
  const diskConfig = readDiskSnapshot();
  if (diskConfig) {
    globalThis.__widgetControllerLastKnownGood = diskConfig;
    return diskConfig;
  }
  return DEFAULT_WIDGET_CONTROLLER_CONFIG;
}

function commitCaches(config: WidgetControllerConfig): void {
  globalThis.__widgetControllerLastKnownGood = config;
  writeDiskSnapshot(config);
}

async function fetchConfigFromMongo(): Promise<WidgetControllerConfig> {
  if (globalThis.__widgetControllerInFlight) {
    return globalThis.__widgetControllerInFlight;
  }

  const queryPromise = (async (): Promise<WidgetControllerConfig> => {
    try {
      await connectDB();
      const doc = (await AppSettingModel.findOne({
        key: WIDGET_CONTROLLER_CONFIG_KEY,
      }).lean()) as Record<string, unknown> | null;

      const resolved = doc
        ? normalizeWidgetControllerConfig(doc)
        : DEFAULT_WIDGET_CONTROLLER_CONFIG;

      commitCaches(resolved);
      return resolved;
    } catch (err) {
      console.warn('[WidgetController] MongoDB read failed, using fallback:', err);
      return getFallbackConfig();
    } finally {
      globalThis.__widgetControllerInFlight = undefined;
    }
  })();

  globalThis.__widgetControllerInFlight = queryPromise;
  return queryPromise;
}

/**
 * Authoritative read for Dashboard SSR & Settings (always fresh from MongoDB, with fallback).
 */
export async function getWidgetControllerConfig(): Promise<WidgetControllerConfig> {
  return fetchConfigFromMongo();
}

/**
 * Ultra-resilient read for /widget-controller.js and /api/widget-mode.
 * Always reads fresh from MongoDB for instant cross-worker consistency,
 * and falls back to last-known-good RAM/disk snapshot if MongoDB takes >1.2s or fails.
 */
export async function getWidgetControllerConfigFast(): Promise<WidgetControllerConfig> {
  let timeoutId: ReturnType<typeof setTimeout> | undefined;
  try {
    const timeoutPromise = new Promise<WidgetControllerConfig>((resolve) => {
      timeoutId = setTimeout(() => {
        resolve(getFallbackConfig());
      }, FAST_DB_TIMEOUT_MS);
    });
    return await Promise.race([fetchConfigFromMongo(), timeoutPromise]);
  } catch {
    return getFallbackConfig();
  } finally {
    if (timeoutId) clearTimeout(timeoutId);
  }
}

/**
 * Persists a widget mode or URL update atomically to MongoDB, RAM cache, and disk snapshot.
 */
export async function updateWidgetControllerConfig(
  input: WidgetControllerUpdateInput
): Promise<ActionResult<{ config: WidgetControllerConfig }>> {
  try {
    await connectDB();
    const existing = (await AppSettingModel.findOne({
      key: WIDGET_CONTROLLER_CONFIG_KEY,
    }).lean()) as Record<string, unknown> | null;

    const now = new Date();
    const merged = normalizeWidgetControllerConfig({
      ...(existing || {}),
      ...input,
      updatedAt: now.toISOString(),
    });

    await AppSettingModel.collection.updateOne(
      { key: WIDGET_CONTROLLER_CONFIG_KEY },
      {
        $set: {
          key: WIDGET_CONTROLLER_CONFIG_KEY,
          activeWidget: merged.activeWidget,
          aiScriptUrl: merged.aiScriptUrl,
          humanTimeScriptUrl: merged.humanTimeScriptUrl,
          humanEmbedScriptUrl: merged.humanEmbedScriptUrl,
          humanDataSite: merged.humanDataSite,
          humanDataBrand: merged.humanDataBrand,
          updatedAt: now,
        },
        $setOnInsert: { createdAt: now },
      },
      { upsert: true }
    );

    globalThis.__widgetControllerInFlight = undefined;
    commitCaches(merged);

    return ok({ config: merged });
  } catch (error: unknown) {
    console.error('[WidgetController] Failed to update config:', error);
    return fail(error, 'Failed to update widget controller configuration');
  }
}
