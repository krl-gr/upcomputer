import { currentThreadGroup } from "@t3tools/client-runtime/state/thread-groups";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { ThreadGroup } from "@t3tools/contracts/orchestrationV2";

import { appAtomRegistry } from "../../state/atom-registry";
import { environmentServerConfigsAtom } from "../../state/server";
import { environmentThreadShells } from "../../state/threads";

/**
 * The group a draft's thread starts in, with its current name and icon. Undefined where the
 * machine has Thread groups off; one that is offline decides for itself when the thread arrives.
 */
export function draftSendGroup(
  group: ThreadGroup | undefined,
  environmentId: EnvironmentId,
): ThreadGroup | undefined {
  if (!group) return undefined;
  const config = appAtomRegistry.get(environmentServerConfigsAtom).get(environmentId);
  if (config && !config.settings.threadGroupsEnabled) return undefined;
  return (
    currentThreadGroup(appAtomRegistry.get(environmentThreadShells.threadShellsAtom), group.id) ??
    group
  );
}
