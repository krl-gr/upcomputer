import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";

import { useWorkspaceState } from "../../state/workspace";
import { chooseTasksEnvironment, tasksEnvironments } from "./taskListState";
import { useTasksPreferences } from "./tasksPreferences";

/** The computer the Tasks tab shows, and the ones it can show. */
export function useTasksEnvironment() {
  const { environments } = useWorkspaceState();
  const picked = useTasksPreferences().environmentId as EnvironmentId | null;
  const choices = tasksEnvironments(environments);
  const environmentId = chooseTasksEnvironment(choices, picked);
  const environment = choices.find((choice) => choice.environmentId === environmentId) ?? null;
  return {
    choices,
    environmentId,
    environment,
    connected: environment?.connectionState === "connected",
  };
}
