import type { ClientSettings } from "@t3tools/contracts/settings";

import { getClientSettings, useClientSettings } from "../hooks/useSettings";
import { isProductFeatureShown } from "../product/productFlags";

const selectSubagentsEnabled = (settings: Pick<ClientSettings, "subagentsEnabled">) =>
  settings.subagentsEnabled;

/** Whether this build offers the "Subagents" switch: only where the `subagents` flag leaves it opt-in. */
export function isSubagentsSettingShown(): boolean {
  return !isProductFeatureShown("subagents");
}

/** Whether the Subagents UI shows: always with the `subagents` flag, otherwise once turned on. */
export function areSubagentsShown(
  settings: Pick<ClientSettings, "subagentsEnabled"> = getClientSettings(),
): boolean {
  return !isSubagentsSettingShown() || selectSubagentsEnabled(settings);
}

export function useSubagentsShown(): boolean {
  const enabled = useClientSettings(selectSubagentsEnabled);
  return !isSubagentsSettingShown() || enabled;
}
