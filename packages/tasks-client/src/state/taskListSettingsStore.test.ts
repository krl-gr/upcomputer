import { EnvironmentAuthorizationError } from "@t3tools/contracts/auth";
import {
  DEFAULT_TASK_LIST_SETTINGS,
  type TaskChange,
  type TaskListSettings,
} from "@t3tools/tasks-contracts/v1";
import { expect, it } from "vite-plus/test";

import type { TasksWebRpcClient } from "../rpc/index.ts";
import { TaskListSettingsStore } from "./taskListSettingsStore.ts";

// oxlint-disable-next-line t3code/no-real-time-wait-in-tests -- a zero-delay macrotask boundary, not a wait for time
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

/** A computer that answers each request when the test says so. */
async function computer(options: { readonly settings?: TaskListSettings | null } = {}) {
  let settings = options.settings === undefined ? DEFAULT_TASK_LIST_SETTINGS : options.settings;
  const writes: Array<{ save: () => void; fail: (error: unknown) => void }> = [];
  let notify = (_change: TaskChange) => {};
  const client = {
    tasks: {
      subscribe: (listener: typeof notify) => {
        notify = listener;
        return () => {};
      },
      getListSettings: async () => {
        if (settings === null) throw new Error("Unknown request tag");
        return settings;
      },
      updateListSettings: (patch: { statusGroupOpen: Record<string, boolean> }) =>
        new Promise<TaskListSettings>((resolve, reject) => {
          writes.push({
            save: () => {
              const base = settings ?? DEFAULT_TASK_LIST_SETTINGS;
              settings = {
                ...base,
                statusGroupOpen: { ...base.statusGroupOpen, ...patch.statusGroupOpen },
              };
              resolve(settings);
            },
            fail: reject,
          });
        }),
    },
  } as unknown as TasksWebRpcClient;
  const store = new TaskListSettingsStore(client);
  /** Every state of the open groups the list was drawn in. */
  const drawn: Array<Readonly<Record<string, boolean>>> = [];
  store.subscribe(() => {
    const next = store.getSnapshot().settings.statusGroupOpen;
    if (JSON.stringify(next) !== JSON.stringify(drawn.at(-1))) drawn.push(next);
  });
  store.retain();
  await flush();
  return {
    store,
    writes,
    drawn,
    groups: () => store.getSnapshot().settings.statusGroupOpen,
    changeElsewhere: async (statusGroupOpen: Record<string, boolean>) => {
      settings = { ...DEFAULT_TASK_LIST_SETTINGS, statusGroupOpen };
      notify({ kind: "changed", listSettingsChanged: true } as TaskChange);
      await flush();
    },
  };
}

it("shows a tap at once and keeps it once the computer saved it", async () => {
  const { store, writes, drawn, groups } = await computer();
  store.setGroupOpen("done", true);
  expect(groups()).toEqual({ done: true });
  writes[0]!.save();
  await flush();
  expect(groups()).toEqual({ done: true });
  expect(drawn).toEqual([{}, { done: true }]);
});

it("a tap the computer did not save goes back, and leaves the other groups alone", async () => {
  const { store, writes, groups } = await computer();
  store.setGroupOpen("done", true);
  store.setGroupOpen("to do", false);
  writes[0]!.fail(new Error("Studio is not connected."));
  await flush();
  expect(groups()).toEqual({ "to do": false });
  writes[1]!.save();
  await flush();
  expect(groups()).toEqual({ "to do": false });
});

it("follows the last of several quick taps, whatever order they are answered in", async () => {
  const { store, writes, drawn } = await computer();
  store.setGroupOpen("done", true);
  store.setGroupOpen("done", false);
  writes[0]!.save();
  await flush();
  writes[1]!.save();
  await flush();
  expect(drawn).toEqual([{}, { done: true }, { done: false }]);
});

it("follows the desktop, but not over a tap still being saved", async () => {
  const { store, writes, groups, changeElsewhere } = await computer();
  await changeElsewhere({ blocked: false });
  expect(groups()).toEqual({ blocked: false });
  store.setGroupOpen("done", true);
  await changeElsewhere({ blocked: true });
  expect(groups()).toEqual({ blocked: true, done: true });
  writes[0]!.fail(new Error("Studio is not connected."));
  await flush();
  expect(groups()).toEqual({ blocked: true });
});

it("keeps the choice on this device when the computer never takes it", async () => {
  const older = await computer({ settings: null });
  expect(older.store.getSnapshot().status).toBe("failed");
  older.store.setGroupOpen("done", true);
  older.writes[0]!.fail(new Error("Unknown request tag"));
  await flush();
  expect(older.groups()).toEqual({ done: true });

  const readOnly = await computer();
  readOnly.store.setGroupOpen("done", true);
  readOnly.writes[0]!.fail(
    new EnvironmentAuthorizationError({
      message: "This connection requires operate.",
      requiredScope: "orchestration:operate",
    }),
  );
  await flush();
  expect(readOnly.groups()).toEqual({ done: true });
});

it("drops a tap that was not saved once settings that could not be read are", async () => {
  const { store, writes, groups, changeElsewhere } = await computer({ settings: null });
  store.setGroupOpen("to do", false);
  writes[0]!.fail(new Error("Studio is not connected."));
  await flush();
  store.setGroupOpen("done", true);
  await changeElsewhere({ blocked: false });
  expect(groups()).toEqual({ blocked: false, done: true });
  await changeElsewhere({ "to do": true });
  expect(groups()).toEqual({ "to do": true, done: true });
});
