import { useAtomValue } from "@effect/atom-react";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/shell";
import {
  createThreadGroupDestinationsCache,
  threadGroups,
  type ThreadGroupDestination,
} from "@t3tools/client-runtime/state/thread-groups";
import { useState } from "react";

import { scopedProjectKey } from "../../lib/scopedEntities";
import { useProjects } from "../../state/entities";
import { connectedEnvironmentIdsAtom } from "../../state/presentation";
import { threadRowPermissionsAtom } from "../../state/thread-row-permissions-atom";
import { useWorkspaceState } from "../../state/workspace";

/** Keeps each group's destinations the same array while they stay the same, for memoized rows. */
function createDestinationsByGroup() {
  const caches = new Map<string, ReturnType<typeof createThreadGroupDestinationsCache>>();
  return (
    groupId: string,
    input: Parameters<ReturnType<typeof createThreadGroupDestinationsCache>>[0],
  ) => {
    let read = caches.get(groupId);
    if (!read) caches.set(groupId, (read = createThreadGroupDestinationsCache()));
    return read(input);
  };
}

/** Where a new thread in a group can start: the projects and machines its members are on. */
export function useThreadGroupDestinations(threads: ReadonlyArray<EnvironmentThreadShell>) {
  const [readDestinations] = useState(createDestinationsByGroup);
  const projects = useProjects();
  const connected = useAtomValue(connectedEnvironmentIdsAtom);
  const permissions = useAtomValue(threadRowPermissionsAtom);
  const { environments } = useWorkspaceState();
  const membersByGroup = threadGroups(threads.filter((thread) => thread.archivedAt === null));
  const projectByKey = new Map(
    projects.map((project) => [scopedProjectKey(project.environmentId, project.id), project]),
  );
  return (groupId: string): ReadonlyArray<ThreadGroupDestination> =>
    readDestinations(groupId, {
      members: membersByGroup.get(groupId) ?? [],
      projectLabel: ({ environmentId, projectId }) => {
        const project = projectByKey.get(scopedProjectKey(environmentId, projectId));
        return project &&
          project.archivedAt == null &&
          connected.includes(environmentId) &&
          permissions.get(environmentId)?.canGroupThreads === true
          ? project.title
          : null;
      },
      environmentLabel: (environmentId) =>
        environments.find((environment) => environment.environmentId === environmentId)
          ?.environmentLabel ?? null,
    });
}
