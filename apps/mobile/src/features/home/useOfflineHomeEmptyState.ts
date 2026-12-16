import { useGT } from "gt-react-native";
import { use } from "react";

import type { WorkspaceState } from "../../state/workspaceModel";
import { ComputerOfflineContext } from "./computerOffline";
import type { HomeEmptyState } from "./home-empty-state";

/** Chats has nothing to list and waits for a computer that has not connected yet. */
export function homeWaitsForComputer(emptyState: HomeEmptyState, state: WorkspaceState) {
  return emptyState.loading && !state.isLoadingConnections && !state.hasReadyEnvironment;
}

/**
 * Up.computer: once the workspace says its computer is offline, "Connecting to environment"
 * says so too and offers the same Retry as the header. A connection clears it.
 */
export function useOfflineHomeEmptyState(emptyState: HomeEmptyState, state: WorkspaceState) {
  const gt = useGT();
  const offline = use(ComputerOfflineContext);
  if (offline === null || !homeWaitsForComputer(emptyState, state)) {
    return { ...emptyState, retry: undefined };
  }
  return {
    title: offline.label,
    detail: gt`Reconnect to load its chats.`,
    loading: false,
    showsAddEnvironment: false,
    retry: offline.retry,
  };
}
