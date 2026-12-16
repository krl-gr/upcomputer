import { EnvironmentId } from "@t3tools/contracts";
import { describe, expect, it, vi } from "vite-plus/test";

import type { WorkspaceState } from "../../state/workspaceModel";
import { deriveHomeEmptyState } from "./home-empty-state";
import { homeWaitsForComputer } from "./useOfflineHomeEmptyState";

vi.mock("../connection/useRetryEnvironment", () => ({ useRetryEnvironment: () => () => {} }));

const reconnecting = {
  environmentId: EnvironmentId.make("environment-1"),
  environmentLabel: "corex",
  displayUrl: "",
  isRelayManaged: false,
  isEnabled: true,
  isPinned: false,
  connectionState: "reconnecting",
  connectionError: "Environment did not respond before the connection timeout.",
  connectionErrorTraceId: null,
} as const;

function workspaceState(overrides: Partial<WorkspaceState>): WorkspaceState {
  return {
    isLoadingConnections: false,
    hasConnections: true,
    hasLoadedShellSnapshot: false,
    hasPendingShellSnapshot: false,
    hasSyncingConnectedEnvironment: false,
    hasReadyEnvironment: false,
    hasConnectingEnvironment: true,
    connectingEnvironments: [reconnecting],
    connectionState: "reconnecting",
    connectionError: reconnecting.connectionError,
    shellSnapshotError: null,
    networkStatus: "online",
    ...overrides,
  };
}

const waits = (state: WorkspaceState) =>
  homeWaitsForComputer(deriveHomeEmptyState(state, 0), state);

describe("Chats waiting for its computer", () => {
  it("counts a computer that has not connected yet, which turns offline after a while", () => {
    expect(waits(workspaceState({}))).toBe(true);
  });

  it("leaves out saved environments still loading and a connected computer syncing threads", () => {
    expect(waits(workspaceState({ isLoadingConnections: true }))).toBe(false);
    expect(
      waits(
        workspaceState({
          hasReadyEnvironment: true,
          hasConnectingEnvironment: false,
          connectingEnvironments: [],
          connectionState: "connected",
          connectionError: null,
          hasPendingShellSnapshot: true,
          hasSyncingConnectedEnvironment: true,
        }),
      ),
    ).toBe(false);
  });
});
