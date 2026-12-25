import type { EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";
import * as SecureStore from "expo-secure-store";

import { useThreadDevicePreviewCount } from "../../state/device";
import { useThreadServerBrowserTabCount } from "../../state/preview";
import { createPreviewPillsSwitch, previewPillSources } from "./previewPills.logic";

const previewPills = createPreviewPillsSwitch(SecureStore);

export const setPreviewPillsShown = previewPills.set;
export const usePreviewPillsShown = previewPills.useValue;

/** What the thread's browser and device pills count. A pill at 0 is not drawn. */
export function useThreadPreviewPillCounts(input: {
  readonly environmentId: EnvironmentId;
  readonly threadId: ThreadId;
  readonly devicesEnabled: boolean;
  readonly browserEnabled: boolean;
}) {
  const { environmentId, threadId } = input;
  const sources = previewPillSources(usePreviewPillsShown(), {
    devices: input.devicesEnabled,
    browser: input.browserEnabled,
  });
  return {
    devicePreviewCount: useThreadDevicePreviewCount({
      environmentId,
      threadId,
      enabled: sources.devices,
    }),
    browserTabCount: useThreadServerBrowserTabCount({
      environmentId,
      threadId,
      enabled: sources.browser,
    }),
  };
}
