'use server';

import { revalidatePath } from 'next/cache';
import {
  isValidWidgetMode,
  type WidgetControllerConfig,
  type WidgetControllerUpdateInput,
  type WidgetMode,
} from '@/lib/widgetControllerConfig';
import {
  getWidgetControllerConfig,
  updateWidgetControllerConfig,
} from '@/services/widget/widgetController.service';
import { fail, type ActionResult } from '@/lib/shared';

function revalidateWidgetPaths() {
  for (const route of ['/', '/new-live-chat', '/new-live-chat/settings']) {
    try {
      revalidatePath(route);
    } catch {}
  }
}

export async function getWidgetControllerConfigAction(): Promise<WidgetControllerConfig> {
  return getWidgetControllerConfig();
}

export async function setWidgetModeAction(
  activeWidget: WidgetMode
): Promise<ActionResult<{ config: WidgetControllerConfig }>> {
  if (!isValidWidgetMode(activeWidget)) {
    return fail('Invalid widget mode. Expected "ai" or "human".');
  }
  const result = await updateWidgetControllerConfig({ activeWidget });
  if (result.success) revalidateWidgetPaths();
  return result;
}

export async function saveWidgetControllerConfigAction(
  input: WidgetControllerUpdateInput
): Promise<ActionResult<{ config: WidgetControllerConfig }>> {
  if (input.activeWidget !== undefined && !isValidWidgetMode(input.activeWidget)) {
    return fail('Invalid widget mode. Expected "ai" or "human".');
  }
  const result = await updateWidgetControllerConfig(input);
  if (result.success) revalidateWidgetPaths();
  return result;
}
