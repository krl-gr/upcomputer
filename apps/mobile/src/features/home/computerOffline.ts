import { createContext, useState } from "react";
import { useGT } from "gt-react-native";

import { useDeadlinePassed } from "../../lib/clock";
import type { WorkspaceState } from "../../state/workspaceModel";
import { useRetryEnvironment } from "../connection/useRetryEnvironment";
import type { WorkspaceConnectionStatusPresentation } from "./workspace-connection-status";

/** How long the workspace waits for its computer before it says the computer is offline. */
export const COMPUTER_OFFLINE_AFTER_MS = 10_000;

/**
 * No computer is connected and an enabled one is still trying. A phone that is offline itself
 * says so instead, and saved environments still loading are not a wait yet.
 */
export function waitsForComputer(state: WorkspaceState) {
  return (
    state.networkStatus !== "offline" &&
    !state.isLoadingConnections &&
    !state.hasReadyEnvironment &&
    state.connectingEnvironments.length > 0
  );
}

export interface ComputerOffline {
  readonly label: string;
  /** Retries the enabled computers still connecting and waits the full time again. */
  readonly retry: () => void;
}

/**
 * Up.computer: once the workspace has waited a while for its computer, it is offline until a
 * computer connects. One timer for the whole workspace, so every header and the empty Chats list
 * switch together, and Retry from any of them restarts it for all.
 */
export function useComputerOfflineWait(state: WorkspaceState): ComputerOffline | null {
  const gt = useGT();
  const retryEnvironment = useRetryEnvironment();
  const waiting = waitsForComputer(state);
  const [waitingSince, setWaitingSince] = useState(() => (waiting ? Date.now() : null));
  // The updater reads the clock when the wait starts; the compiler would cache a bare reading.
  if (waiting !== (waitingSince !== null)) setWaitingSince(() => (waiting ? Date.now() : null));
  const offline = useDeadlinePassed(
    waiting && waitingSince !== null ? waitingSince + COMPUTER_OFFLINE_AFTER_MS : null,
  );
  if (!waiting || !offline) return null;
  return {
    label: gt`Computer offline`,
    retry: () => {
      setWaitingSince(Date.now());
      for (const environment of state.connectingEnvironments) {
        void retryEnvironment(environment.environmentId);
      }
    },
  };
}

export const ComputerOfflineContext = createContext<ComputerOffline | null>(null);

/** The header status says the computer is offline, without a spinner, while that lasts. */
export function withComputerOffline(
  presentation: WorkspaceConnectionStatusPresentation | null,
  offline: ComputerOffline | null,
): WorkspaceConnectionStatusPresentation | null {
  if (offline === null || presentation === null || presentation.syncing) return presentation;
  return { label: offline.label, showsProgress: false, syncing: false };
}
