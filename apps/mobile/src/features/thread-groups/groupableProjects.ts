import { isPickableProjectMember } from "@t3tools/client-runtime/state/project-grouping";
import type { EnvironmentProject } from "@t3tools/client-runtime/state/shell";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";

import type { ThreadRowPermissions } from "../../state/thread-row-permissions";

export interface GroupableProjectsInput {
  readonly projects: ReadonlyArray<EnvironmentProject>;
  readonly connected: ReadonlyArray<EnvironmentId>;
  readonly permissions: ReadonlyMap<EnvironmentId, Pick<ThreadRowPermissions, "canGroupThreads">>;
}

/** Open projects on connected computers where this person may start a thread in a group. */
export function groupableProjects({
  projects,
  connected,
  permissions,
}: GroupableProjectsInput): ReadonlyArray<EnvironmentProject> {
  return projects.filter(
    (project) =>
      isPickableProjectMember(project) &&
      connected.includes(project.environmentId) &&
      permissions.get(project.environmentId)?.canGroupThreads === true,
  );
}

/**
 * Opens the picked project as `readNow` has it, or reports that it cannot use groups any more: the
 * choices may have been on screen for a while.
 */
export function openPickedProject(
  picked: Pick<EnvironmentProject, "environmentId" | "id">,
  options: {
    readonly readNow: () => ReadonlyArray<EnvironmentProject>;
    readonly open: (project: EnvironmentProject) => void;
    readonly unavailable: () => void;
  },
): void {
  const project = options
    .readNow()
    .find(({ environmentId, id }) => environmentId === picked.environmentId && id === picked.id);
  if (project) options.open(project);
  else options.unavailable();
}
