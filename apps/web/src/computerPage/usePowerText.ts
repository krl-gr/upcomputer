import type { HostPowerSnapshot } from "@t3tools/contracts/background";
import { useGT } from "gt-react";

/** Null when the computer does not know, or last knew a while ago. */
export function usePowerText(power: HostPowerSnapshot | null): string | null {
  const gt = useGT();
  if (power === null || power.stale || power.onBattery === "unknown") return null;
  if (power.onBattery === "false") return gt`Plugged in`;
  return power.lowPowerMode === "true" ? gt`On battery, low power mode` : gt`On battery`;
}
