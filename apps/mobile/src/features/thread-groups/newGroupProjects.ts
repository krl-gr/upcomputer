import { isScratchProject } from "@t3tools/client-runtime/state/projects";
import type { EnvironmentProject } from "@t3tools/client-runtime/state/shell";
import * as AsyncResult from "effect/reactivity/AsyncResult";

import { appAtomRegistry } from "../../state/atom-registry";
import { mobilePreferencesAtom } from "../../state/preferences";
import { connectedEnvironmentIdsAtom } from "../../state/presentation";
import { environmentProjects } from "../../state/projects";
import { environmentServerConfigsAtom } from "../../state/server";
import { threadRowPermissionsAtom } from "../../state/thread-row-permissions-atom";
import { workspaceConnections } from "../../state/workspace";
import { isSameRepository } from "../threads/new-task-project-selection";
import { groupableProjects } from "./groupableProjects";

export interface NewGroupProject {
  readonly project: EnvironmentProject;
  /** The project's name, with its computer when the choices are on more than one. */
  readonly label: string;
}

/** The projects a new group's first thread can start in right now. */
export function readGroupableProjects(): ReadonlyArray<EnvironmentProject> {
  return groupableProjects({
    projects: appAtomRegistry.get(environmentProjects.projectsAtom),
    connected: appAtomRegistry.get(connectedEnvironmentIdsAtom),
    permissions: appAtomRegistry.get(threadRowPermissionsAtom),
  });
}

/**
 * Where the first thread of a new group can start: open projects on connected computers that have
 * Thread groups on. Only the last used project, or its copy on such a computer, when there is one.
 */
export function readNewGroupProjects(): ReadonlyArray<NewGroupProject> {
  const configs = appAtomRegistry.get(environmentServerConfigsAtom);
  const projects = appAtomRegistry.get(environmentProjects.projectsAtom);
  const open = readGroupableProjects();

  const preferences = appAtomRegistry.get(mobilePreferencesAtom);
  const saved = AsyncResult.isSuccess(preferences) ? preferences.value : undefined;
  const lastRef =
    saved?.useLastProjectForNewThreads === false ? undefined : saved?.lastThreadProject;
  const last =
    projects.find(
      ({ environmentId, id }) =>
        environmentId === lastRef?.environmentId && id === lastRef.projectId,
    ) ?? null;
  const preferred =
    open.find((project) => project === last) ??
    open.find((project) => isSameRepository(project, last));
  if (preferred) return [{ project: preferred, label: preferred.title }];

  const named = open.filter(
    (project) =>
      !isScratchProject(project, configs.get(project.environmentId)?.scratchWorkspaceRoot),
  );
  const choices = named.length > 0 ? named : open;
  const severalComputers = new Set(choices.map(({ environmentId }) => environmentId)).size > 1;
  const environments = appAtomRegistry.get(workspaceConnections.environmentsAtom);
  return choices.map((project) => {
    const computer = severalComputers
      ? environments.find(({ environmentId }) => environmentId === project.environmentId)
          ?.environmentLabel
      : undefined;
    return { project, label: computer ? `${project.title} · ${computer}` : project.title };
  });
}
