import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/shell";
import { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { ThreadGroup } from "@t3tools/contracts/orchestrationV2";
import { beforeEach, describe, expect, it } from "vite-plus/test";

import { makeThreadShellFixture } from "../../test-fixtures";
import { dismissThreadUndoNotice, readThreadUndoNotice } from "../home/thread-undo-notice";
import {
  groupableThreadKey,
  makeThreadGroupMoveRunner,
  planThreadGroupMoves,
  retryableMoves,
  type FailedThreadGroupMove,
  type ThreadGroupMove,
} from "./threadGroupMoveRunner";

const state = {
  /** Holds a thread's next write until the promise settles. */
  slow: new Map<string, Promise<void>>(),
  offline: [] as string[],
  shells: [] as EnvironmentThreadShell[],
  writes: [] as ThreadGroupMove[],
  reports: [] as {
    failed: ReadonlyArray<FailedThreadGroupMove>;
    retry: (moves: ReadonlyArray<ThreadGroupMove>) => Promise<number>;
  }[],
};

const runMoves = makeThreadGroupMoveRunner({
  // As the server does: a write is refused when the thread is not in `expectedGroup`.
  write: async (move) => {
    if (state.offline.includes(move.thread.environmentId))
      return { move, reason: "offline", error: null };
    state.writes.push(move);
    const slow = state.slow.get(move.thread.id);
    state.slow.delete(move.thread.id);
    if (slow) await slow;
    const index = state.shells.findIndex(
      (shell) => groupableThreadKey(shell) === groupableThreadKey(move.thread),
    );
    const shell = state.shells[index]!;
    if (
      shell.group?.id !== move.expectedGroup?.id ||
      shell.group?.name !== move.expectedGroup?.name
    )
      return { move, reason: "failed", error: new Error("The thread group changed.") };
    state.shells = state.shells.with(index, { ...shell, group: move.group });
    return null;
  },
  report: (failed, _total, retry) => state.reports.push({ failed, retry }),
});
const moveThreadsToGroup = (threads: EnvironmentThreadShell[], group: ThreadGroup) =>
  runMoves(planThreadGroupMoves(threads, group));
const removeThreadsFromGroup = (threads: EnvironmentThreadShell[]) =>
  runMoves(planThreadGroupMoves(threads, null), { offerUndo: true });
const retryable = () =>
  retryableMoves(
    state.reports[0]!.failed,
    new Map(state.shells.map((shell) => [groupableThreadKey(shell), shell])),
  );

const alpha: ThreadGroup = { id: "alpha", name: "Alpha" };
const beta: ThreadGroup = { id: "beta", name: "Beta" };
const thread = (id: string, group: ThreadGroup | null, environmentId = "mac") =>
  makeThreadShellFixture({ id, group, environmentId: EnvironmentId.make(environmentId) } as never);
const groupOf = (id: string) => state.shells.find((shell) => shell.id === id)?.group?.id ?? null;

beforeEach(() => {
  dismissThreadUndoNotice();
  state.slow.clear();
  state.offline = [];
  state.writes = [];
  state.reports = [];
  state.shells = [thread("a", alpha), thread("b", alpha, "pc"), thread("c", null)];
});

describe("moving threads between groups", () => {
  it("writes only the threads that change", async () => {
    await moveThreadsToGroup(state.shells, alpha);
    expect(state.writes).toMatchObject([
      { thread: { id: "c" }, group: alpha, expectedGroup: null },
    ]);
    expect(readThreadUndoNotice()).toBeNull();
  });

  it("moves what it can and offers the offline machine's threads again", async () => {
    state.offline = ["pc"];
    await moveThreadsToGroup(state.shells, beta);
    expect([groupOf("a"), groupOf("b"), groupOf("c")]).toEqual(["beta", "alpha", "beta"]);
    expect(state.reports[0]!.failed.map(({ reason }) => reason)).toEqual(["offline"]);

    state.offline = [];
    await state.reports[0]!.retry(retryable());
    expect(groupOf("b")).toBe("beta");
  });

  it("keeps a move made elsewhere since the threads were picked, with nothing to try again", async () => {
    const picked = [...state.shells];
    state.shells = state.shells.with(0, thread("a", beta));
    await moveThreadsToGroup(picked, { id: "gamma", name: "Gamma" });
    expect(groupOf("a")).toBe("beta");
    expect(state.reports).toHaveLength(1);
    expect(retryable()).toEqual([]);
  });

  it("offers nothing to try again once the group was renamed, which the server refuses", async () => {
    state.offline = ["pc"];
    await moveThreadsToGroup([state.shells[1]!], beta);
    expect(retryable()).toHaveLength(1);
    state.shells = state.shells.with(1, thread("b", { id: "alpha", name: "Renamed" }, "pc"));
    expect(retryable()).toEqual([]);
  });
});

describe("undoing a removal", () => {
  it("puts every thread back where it was", async () => {
    state.shells = [thread("a", alpha), thread("b", beta, "pc")];
    await removeThreadsFromGroup(state.shells);
    expect([groupOf("a"), groupOf("b")]).toEqual([null, null]);
    expect(readThreadUndoNotice()).toMatchObject({ action: "Ungrouped", count: 2 });

    state.writes = [];
    await readThreadUndoNotice()!.undo();
    expect([groupOf("a"), groupOf("b")]).toEqual(["alpha", "beta"]);
    expect(state.writes.map(({ expectedGroup }) => expectedGroup)).toEqual([null, null]);
    expect(readThreadUndoNotice()).toBeNull();
  });

  it("lets a move synced from another device win over the undo", async () => {
    await removeThreadsFromGroup([state.shells[0]!]);
    state.shells = state.shells.with(0, thread("a", beta));
    await readThreadUndoNotice()!.undo();
    expect(groupOf("a")).toBe("beta");
  });

  it("drops the notice when the thread is grouped again here", async () => {
    await removeThreadsFromGroup([state.shells[0]!]);
    expect(readThreadUndoNotice()).not.toBeNull();
    await moveThreadsToGroup([state.shells[0]!], beta);
    expect(readThreadUndoNotice()).toBeNull();
  });

  it("keeps the newer undo when an older, slower removal lands after it", async () => {
    const [a, b] = [state.shells[0]!, state.shells[1]!];
    const { promise, resolve } = Promise.withResolvers<void>();
    state.slow.set("b", promise);
    const older = removeThreadsFromGroup([a, b]);
    // `a` left its group at once and was put in another one while `b` is still being written.
    await moveThreadsToGroup([state.shells[0]!], beta);
    await removeThreadsFromGroup([state.shells[0]!]);
    const newer = readThreadUndoNotice();
    expect(newer).toMatchObject({ action: "Ungrouped", count: 1 });

    resolve();
    await older;
    expect(readThreadUndoNotice()).toBe(newer);
    await newer!.undo();
    expect([groupOf("a"), groupOf("b")]).toEqual(["beta", null]);
  });

  it("offers to undo only the threads no newer move has taken", async () => {
    const { promise, resolve } = Promise.withResolvers<void>();
    state.slow.set("b", promise);
    const removal = removeThreadsFromGroup([state.shells[0]!, state.shells[1]!]);
    await moveThreadsToGroup([state.shells[0]!], beta);
    resolve();
    await removal;
    expect(readThreadUndoNotice()).toMatchObject({ count: 1 });
    await readThreadUndoNotice()!.undo();
    expect([groupOf("a"), groupOf("b")]).toEqual(["beta", "alpha"]);
  });
});
