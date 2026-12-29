import { EnvironmentAuthorizationError } from "@t3tools/contracts/auth";
import { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { EnvironmentRpcUnavailableError } from "@t3tools/client-runtime/rpc";
import { createElement } from "react";
import { create } from "react-test-renderer";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

const rpc = vi.hoisted(() => ({ request: vi.fn() }));

vi.mock("../../../apps/web/src/extensionApi.ts", () => ({
  requestExperimentalFeatureRpc: rpc.request,
}));

import {
  readPlannerAvailability,
  readTasksWebAccess,
  subscribeTasksWebAccess,
  usePlannerAvailability,
  useTasksWebAccess,
} from "./environmentApi.ts";

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

afterEach(() => {
  rpc.request.mockReset();
  vi.useRealTimers();
});

describe("Tasks access", () => {
  it("reaches a bot view when access resolves before React subscribes", async () => {
    rpc.request.mockResolvedValueOnce({ runCounts: [] });
    const environmentId = EnvironmentId.make("bots-answers-before-subscribe");
    const seen: boolean[] = [];
    let reachEnabled = () => {};
    const enabled = new Promise<void>((resolve) => {
      reachEnabled = resolve;
    });
    function View() {
      const access = useTasksWebAccess(environmentId);
      seen.push(access.canReadAgents);
      if (access.canReadAgents) reachEnabled();
      return null;
    }
    const view = create(createElement(View));
    await enabled;
    expect(seen[0]).toBe(false);
    expect(seen.at(-1)).toBe(true);
    view.unmount();
  });

  it("is enabled once the server answers the Tasks RPC group", async () => {
    rpc.request.mockResolvedValue({ runCounts: [] });
    const environmentId = EnvironmentId.make("environment-with-tasks");
    expect(readTasksWebAccess(environmentId).availability).toBe("loading");
    await settle();
    expect(readTasksWebAccess(environmentId)).toMatchObject({
      availability: "enabled",
      canReadTasks: true,
      canMutateAutomations: true,
    });
    expect(rpc.request).toHaveBeenCalledTimes(1);
  });

  it("is unavailable when the server rejects the Tasks RPC group", async () => {
    rpc.request.mockRejectedValue(new Error("Unknown request tag"));
    const environmentId = EnvironmentId.make("environment-without-tasks");
    readTasksWebAccess(environmentId);
    await settle();
    expect(readTasksWebAccess(environmentId)).toMatchObject({
      availability: "unavailable",
      canReadTasks: false,
    });
  });

  it("asks again when the connection drops in the middle of a check", async () => {
    vi.useFakeTimers();
    rpc.request.mockRejectedValueOnce(new Error("SocketCloseError: 1006"));
    rpc.request.mockResolvedValueOnce({ runCounts: [] });
    const environmentId = EnvironmentId.make("environment-dropped-mid-check");
    readTasksWebAccess(environmentId);
    await vi.advanceTimersByTimeAsync(0);
    expect(readTasksWebAccess(environmentId).availability).toBe("loading");
    await vi.advanceTimersByTimeAsync(250);
    readTasksWebAccess(environmentId);
    await vi.advanceTimersByTimeAsync(0);
    expect(readTasksWebAccess(environmentId).availability).toBe("enabled");
  });

  it.each([
    {
      name: "a server that keeps failing",
      error: () => new Error("database is locked"),
      settled: { checks: 4, afterMs: 1_750 },
      checksInTenMinutes: 26,
    },
    {
      name: "a server that denies access",
      error: () =>
        new EnvironmentAuthorizationError({
          message: "The authenticated token is missing required scope: orchestration:read.",
          requiredScope: "orchestration:read",
        }),
      settled: { checks: 1, afterMs: 0 },
      checksInTenMinutes: 21,
    },
  ])(
    "stops loading on $name, asks it less often, and recovers",
    async ({ name, error, settled, checksInTenMinutes }) => {
      vi.useFakeTimers();
      rpc.request.mockImplementation(() => Promise.reject(error()));
      const environmentId = EnvironmentId.make(name);
      // As a mounted view does: every change reads again.
      const stop = subscribeTasksWebAccess(() => readTasksWebAccess(environmentId));
      readTasksWebAccess(environmentId);
      await vi.advanceTimersByTimeAsync(settled.afterMs);
      expect(rpc.request).toHaveBeenCalledTimes(settled.checks);
      expect(readTasksWebAccess(environmentId).availability).toBe("failed");
      await vi.advanceTimersByTimeAsync(600_000 - settled.afterMs);
      expect(readTasksWebAccess(environmentId).availability).toBe("failed");
      expect(rpc.request).toHaveBeenCalledTimes(checksInTenMinutes);
      rpc.request.mockImplementation(() => Promise.resolve({ runCounts: [] }));
      await vi.advanceTimersByTimeAsync(30_000);
      expect(readTasksWebAccess(environmentId).availability).toBe("enabled");
      stop();
    },
  );

  it("asks again soon after a disconnected environment comes back, then less often", async () => {
    vi.useFakeTimers();
    const disconnected = () =>
      new EnvironmentRpcUnavailableError({ environmentId: "remote", message: "not connected" });
    rpc.request.mockRejectedValueOnce(disconnected());
    rpc.request.mockRejectedValueOnce(disconnected());
    rpc.request.mockResolvedValueOnce({ runCounts: [] });
    const environmentId = EnvironmentId.make("environment-reconnecting");
    readTasksWebAccess(environmentId);
    await vi.advanceTimersByTimeAsync(0);
    expect(readTasksWebAccess(environmentId).availability).toBe("loading");
    // At startup the check often runs before the connection; the sidebar waits on it.
    await vi.advanceTimersByTimeAsync(250);
    readTasksWebAccess(environmentId);
    await vi.advanceTimersByTimeAsync(0);
    expect(rpc.request).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(250);
    readTasksWebAccess(environmentId);
    expect(rpc.request).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(250);
    readTasksWebAccess(environmentId);
    await vi.advanceTimersByTimeAsync(0);
    expect(readTasksWebAccess(environmentId).availability).toBe("enabled");
    expect(rpc.request).toHaveBeenCalledTimes(3);
  });
});

describe("Planner availability", () => {
  it("is enabled when the server answers the schedule range and unavailable when it rejects it", async () => {
    rpc.request.mockResolvedValueOnce({ entries: [], tasks: [] });
    rpc.request.mockRejectedValueOnce(new Error("Unknown request tag"));
    const current = EnvironmentId.make("planner-current");
    const older = EnvironmentId.make("planner-older-server");
    expect(readPlannerAvailability(current)).toBe("loading");
    expect(readPlannerAvailability(older)).toBe("loading");
    await settle();
    expect(readPlannerAvailability(current)).toBe("enabled");
    expect(readPlannerAvailability(older)).toBe("unavailable");
    expect(rpc.request).toHaveBeenCalledTimes(2);
  });

  it("reaches a view when the probe answers before the view subscribes", async () => {
    rpc.request.mockResolvedValueOnce({ entries: [], tasks: [] });
    const environmentId = EnvironmentId.make("planner-answers-before-subscribe");
    const seen: Array<string | null> = [];
    let reachEnabled = () => {};
    const enabled = new Promise<void>((resolve) => {
      reachEnabled = resolve;
    });
    function View() {
      const availability = usePlannerAvailability(environmentId);
      seen.push(availability);
      if (availability === "enabled") reachEnabled();
      return null;
    }
    // Outside act, as in the browser: the render starts the probe, its answer
    // lands in a microtask, and React subscribes later in a passive effect and
    // renders again from its scheduler. A view the answer never reaches stays
    // "loading" and fails this test on its timeout.
    const view = create(createElement(View));
    await enabled;
    expect(seen[0]).toBe("loading");
    expect(seen.at(-1)).toBe("enabled");
    view.unmount();
  });
});
