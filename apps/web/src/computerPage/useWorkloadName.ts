import { resolveProviderInstanceDisplayName } from "@t3tools/client-runtime/state/provider-instance-display";
import { useGT } from "gt-react";

import type { WorkloadRow } from "./useComputerActivity";

export function useWorkloadName() {
  const gt = useGT();
  return ({ workload, thread, provider }: WorkloadRow): string => {
    if (workload.kind === "app") return "Up.computer";
    if (workload.kind === "terminal") return gt`Terminal`;
    if (thread !== null) return thread.title;
    return provider === null
      ? (workload.agent ?? gt`Agent`)
      : resolveProviderInstanceDisplayName(provider);
  };
}
