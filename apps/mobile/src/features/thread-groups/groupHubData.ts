import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/shell";
import { threadGroupEditTargets } from "@t3tools/client-runtime/state/thread-groups";
import type { EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";

import { filterGroupArtifacts } from "../home/sidebar/threadGroupUpcomputer";

/** A group's threads that are not archived, the last active first. */
export function groupHubMembers<
  T extends Parameters<typeof threadGroupEditTargets>[0][number] &
    Pick<EnvironmentThreadShell, "latestUserMessageAt" | "updatedAt">,
>(threads: ReadonlyArray<T>, groupId: string): T[] {
  const activeAt = (thread: T) => Date.parse(thread.latestUserMessageAt ?? thread.updatedAt);
  return threadGroupEditTargets(threads, groupId).sort((a, b) => activeAt(b) - activeAt(a));
}

/** The members' ids by machine: tasks and artifacts name their thread by its id there. */
export function memberIdsByEnvironment(
  members: ReadonlyArray<Pick<EnvironmentThreadShell, "environmentId" | "id">>,
): ReadonlyMap<EnvironmentId, ReadonlySet<ThreadId>> {
  const result = new Map<EnvironmentId, Set<ThreadId>>();
  for (const { environmentId, id } of members) {
    const ids = result.get(environmentId);
    if (ids) ids.add(id);
    else result.set(environmentId, new Set([id]));
  }
  return result;
}

export function groupHubArtifacts<
  T extends { readonly environmentId: EnvironmentId; readonly sourceThreadId: ThreadId | null },
>(artifacts: ReadonlyArray<T>, members: ReadonlyMap<EnvironmentId, ReadonlySet<ThreadId>>): T[] {
  return artifacts.filter((artifact) => {
    const ids = members.get(artifact.environmentId);
    return ids !== undefined && filterGroupArtifacts([artifact], ids).length > 0;
  });
}
