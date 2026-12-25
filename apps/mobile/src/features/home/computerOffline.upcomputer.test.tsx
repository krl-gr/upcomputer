import { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { act, useLayoutEffect } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import type { WorkspaceState } from "../../state/workspaceModel";
import {
  COMPUTER_OFFLINE_AFTER_MS,
  ComputerOfflineContext,
  useComputerOfflineWait,
  withComputerOffline,
  type ComputerOffline,
} from "./computerOffline";
import { deriveHomeEmptyState } from "./home-empty-state";
import { useOfflineHomeEmptyState } from "./useOfflineHomeEmptyState";

const retried: string[] = [];
vi.mock("../connection/useRetryEnvironment", () => ({
  useRetryEnvironment: () => (environmentId: string) => {
    retried.push(environmentId);
  },
}));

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

function workspaceState(overrides: Partial<WorkspaceState> = {}): WorkspaceState {
  return {
    isLoadingConnections: false,
    hasConnections: true,
    hasLoadedShellSnapshot: true,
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

const connected = workspaceState({
  hasReadyEnvironment: true,
  hasConnectingEnvironment: false,
  connectingEnvironments: [],
  connectionState: "connected",
  connectionError: null,
});

const reconnectingStatus = { label: "Reconnecting to corex", showsProgress: true, syncing: false };

let offline: ComputerOffline | null = null;
let emptyState: ReturnType<typeof useOfflineHomeEmptyState> | undefined;

function EmptyChats(props: { readonly state: WorkspaceState }) {
  const value = useOfflineHomeEmptyState(deriveHomeEmptyState(props.state, 0), props.state);
  useLayoutEffect(() => {
    emptyState = value;
  });
  return null;
}

function Workspace(props: { readonly state: WorkspaceState }) {
  const value = useComputerOfflineWait(props.state);
  useLayoutEffect(() => {
    offline = value;
  });
  return (
    <ComputerOfflineContext value={value}>
      <EmptyChats state={props.state} />
    </ComputerOfflineContext>
  );
}

function setup(state: WorkspaceState) {
  const root = createRoot(document.createElement("div"));
  act(() => root.render(<Workspace state={state} />));
  return {
    render: (next: WorkspaceState) => act(() => root.render(<Workspace state={next} />)),
    unmount: () => act(() => root.unmount()),
  };
}

const advance = (ms: number) => act(() => vi.advanceTimersByTime(ms));

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  vi.useFakeTimers();
  retried.length = 0;
  offline = null;
  emptyState = undefined;
});

afterEach(() => {
  vi.useRealTimers();
});

describe("computer offline after a wait", () => {
  it("says the computer is offline once it has not connected for the full wait", () => {
    const app = setup(workspaceState());
    advance(COMPUTER_OFFLINE_AFTER_MS - 1);
    expect(offline).toBeNull();
    advance(1);
    expect(offline?.label).toBe("Computer offline");
    expect(withComputerOffline(reconnectingStatus, offline)).toEqual({
      label: "Computer offline",
      showsProgress: false,
      syncing: false,
    });
    app.unmount();
  });

  it("retries the computers still connecting and waits the full time again", () => {
    const app = setup(workspaceState());
    advance(COMPUTER_OFFLINE_AFTER_MS);
    act(() => offline!.retry());
    expect(retried).toEqual(["environment-1"]);
    expect(offline).toBeNull();
    advance(COMPUTER_OFFLINE_AFTER_MS - 1);
    expect(offline).toBeNull();
    advance(1);
    expect(offline).not.toBeNull();
    app.unmount();
  });

  it("clears when the computer reconnects and starts over when it is lost again", () => {
    const app = setup(workspaceState());
    advance(COMPUTER_OFFLINE_AFTER_MS);
    app.render(connected);
    expect(offline).toBeNull();
    app.render(workspaceState());
    advance(COMPUTER_OFFLINE_AFTER_MS - 1);
    expect(offline).toBeNull();
    advance(1);
    expect(offline).not.toBeNull();
    app.unmount();
  });

  it("leaves a phone that is offline itself and saved environments still loading alone", () => {
    for (const state of [
      workspaceState({ networkStatus: "offline" }),
      workspaceState({ isLoadingConnections: true }),
    ]) {
      const app = setup(state);
      advance(COMPUTER_OFFLINE_AFTER_MS * 3);
      expect(offline).toBeNull();
      app.unmount();
    }
    expect(withComputerOffline(reconnectingStatus, null)).toBe(reconnectingStatus);
  });

  it("turns empty Chats offline with the header and shares its Retry", () => {
    const app = setup(workspaceState({ hasLoadedShellSnapshot: false }));
    expect(emptyState?.retry).toBeUndefined();
    expect(emptyState?.loading).toBe(true);
    advance(COMPUTER_OFFLINE_AFTER_MS);
    expect(emptyState?.title).toBe("Computer offline");
    expect(emptyState?.detail).toBe("Reconnect to load its chats.");
    act(() => emptyState!.retry!());
    expect(retried).toEqual(["environment-1"]);
    expect(offline).toBeNull();
    expect(emptyState?.retry).toBeUndefined();
    app.unmount();
  });
});
