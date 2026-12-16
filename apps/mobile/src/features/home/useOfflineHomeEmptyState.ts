import { useGT } from "gt-react-native";
import { useState } from "react";

import { useDeadlinePassed } from "../../lib/clock";
import type { WorkspaceState } from "../../state/workspaceModel";
import { useRetryEnvironment } from "../connection/useRetryEnvironment";
import type { HomeEmptyState } from "./home-empty-state";

/** How long Chats waits for a computer to answer before it says the computer is offline. */
export const HOME_OFFLINE_AFTER_MS = 10_000;

/** Chats has nothing to list and waits for a computer that has not connected yet. */
export function homeWaitsForComputer(emptyState: HomeEmptyState, state: WorkspaceState) {
  return emptyState.loading && !state.isLoadingConnections && !state.hasReadyEnvironment;
}

/**
 * Up.computer: once Chats has waited a while for its computer, "Connecting to environment" says
 * the computer is offline and offers Retry, which waits that long again. A connection clears it.
 */
export function useOfflineHomeEmptyState(emptyState: HomeEmptyState, state: WorkspaceState) {
  const gt = useGT();
  const retryEnvironment = useRetryEnvironment();
  const waiting = homeWaitsForComputer(emptyState, state);
  const [waitingSince, setWaitingSince] = useState(() => (waiting ? Date.now() : null));
  // The updater reads the clock when the wait starts; the compiler would cache a bare reading.
  if (waiting !== (waitingSince !== null)) setWaitingSince(() => (waiting ? Date.now() : null));
  const offline = useDeadlinePassed(
    waiting && waitingSince !== null ? waitingSince + HOME_OFFLINE_AFTER_MS : null,
  );
  if (!waiting || !offline) return { ...emptyState, retry: undefined };
  return {
    title: gt`Computer offline`,
    detail: gt`Reconnect to load its chats.`,
    loading: false,
    showsAddEnvironment: false,
    retry: () => {
      setWaitingSince(Date.now());
      for (const environment of state.connectingEnvironments) {
        void retryEnvironment(environment.environmentId);
      }
    },
  };
}
