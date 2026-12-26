import * as NodeAssert from "node:assert/strict";
import { test } from "vite-plus/test";

import {
  attentionRunCountGroups,
  taskRunPresentation,
  compareTaskRunStatuses,
  groupTaskRunCounts,
  isFinishedRunStatus,
  runSearchStatus,
} from "./taskRunPresentation.ts";
import { runListStartsWithLatestRun } from "@t3tools/tasks-client/taskRunStatus";

test("pending approval takes precedence over a running task-agent status", () => {
  NodeAssert.equal(taskRunPresentation("running", true)?.label, "Approval");
});

test("a run that waits on a linked computer says so in the words of a run here", () => {
  const label = (status: string, waitingFor: "approval" | "answer" | null) =>
    taskRunPresentation(status, false, "In Progress", waitingFor)?.label;
  NodeAssert.equal(label("running", "approval"), "Approval");
  NodeAssert.equal(label("running", "answer"), "Awaiting Input");
  NodeAssert.equal(label("running", null), "Working");
  NodeAssert.equal(label("completed", "answer"), "Completed");
});

test("interrupted task-agent runs are not presented as working", () => {
  NodeAssert.equal(taskRunPresentation("interrupted", false)?.label, "Interrupted");
});

test("durable finalization states remain truthful while cleanup is retried", () => {
  NodeAssert.equal(taskRunPresentation("finalizing:interrupted", false)?.label, "Interrupted");
  NodeAssert.equal(taskRunPresentation("finalizing:failed", false)?.label, "Failed");
  NodeAssert.equal(taskRunPresentation("finalizing:result", false)?.label, "Finalizing");
  NodeAssert.equal(taskRunPresentation("finalizing:stopped", false)?.label, "Finalizing");
});

test("run badges prioritize working and failed attempts over completed history", () => {
  NodeAssert.deepEqual(["completed", "failed", "running"].sort(compareTaskRunStatuses), [
    "running",
    "failed",
    "completed",
  ]);
});

test("a blocked run awaits input only while its task asks the person", () => {
  // A thread's counts span tasks and know no task status.
  NodeAssert.equal(taskRunPresentation("blocked", false)?.label, "Blocked");
  NodeAssert.equal(taskRunPresentation("blocked", false, "Blocked")?.label, "Blocked");
  NodeAssert.equal(taskRunPresentation("blocked", false, "needs you")?.label, "Awaiting Input");
  NodeAssert.equal(taskRunPresentation("blocked", false, "Needs Input")?.label, "Awaiting Input");
  NodeAssert.equal(taskRunPresentation("blocked:superseded", false, "Needs You")?.label, "Blocked");
  const counts = [
    { status: "completed", count: 1 },
    { status: "blocked:superseded", count: 2 },
    { status: "blocked", count: 1 },
  ];
  NodeAssert.deepEqual(
    groupTaskRunCounts(counts, "Needs You").map(({ label, count, status }) => [
      label,
      count,
      status,
    ]),
    [
      ["Awaiting Input", 1, "blocked"],
      ["Blocked", 2, "blocked:superseded"],
      ["Completed", 1, "completed"],
    ],
  );
  NodeAssert.deepEqual(
    groupTaskRunCounts(counts, "Blocked").map(({ label, count, status }) => [label, count, status]),
    [
      ["Blocked", 3, "blocked"],
      ["Completed", 1, "completed"],
    ],
  );
  // Only the newest of every run, or of a `blocked` count's runs, is the task's latest.
  NodeAssert.deepEqual(
    [null, "blocked", "blocked:superseded", "completed"].map(runListStartsWithLatestRun),
    [true, true, false, false],
  );
});

test("a blocked run replaced by a newer run is history", () => {
  NodeAssert.equal(taskRunPresentation("blocked:superseded", false)?.label, "Blocked");
  NodeAssert.deepEqual(
    ["completed", "blocked:superseded", "blocked"].sort(compareTaskRunStatuses),
    ["blocked", "blocked:superseded", "completed"],
  );
  NodeAssert.equal(runSearchStatus("blocked:superseded"), "blocked");
  NodeAssert.equal(runSearchStatus("failed"), "failed");
});

test("row and task-menu counts merge statuses by label in badge order and drop empty ones", () => {
  NodeAssert.deepEqual(
    groupTaskRunCounts([
      { status: "completed", count: 141 },
      { status: "failed", count: 1 },
      { status: "finalizing:failed", count: 2 },
      { status: "blocked:superseded", count: 3 },
      { status: "running", count: 2 },
      { status: "interrupted", count: 0 },
    ]).map(({ label, count, status }) => [label, count, status]),
    [
      ["Working", 2, "running"],
      ["Failed", 3, "failed"],
      ["Blocked", 3, "blocked:superseded"],
      ["Completed", 141, "completed"],
    ],
    "a count opens the runs of its group's first status",
  );
  NodeAssert.equal(
    groupTaskRunCounts([{ status: "blocked:superseded", count: 1 }])[0]?.className,
    "text-orange-600 dark:text-orange-300",
  );
  NodeAssert.deepEqual(groupTaskRunCounts([]), []);
});

test("a bot's compact pill leaves Completed out and keeps the rest in badge order", () => {
  const groups = groupTaskRunCounts([
    { status: "completed", count: 4 },
    { status: "failed", count: 1 },
    { status: "blocked", count: 2 },
    { status: "running", count: 12 },
  ]);
  NodeAssert.deepEqual(
    attentionRunCountGroups(groups).map(({ label, count }) => [label, count]),
    [
      ["Working", 12],
      ["Failed", 1],
      ["Blocked", 2],
    ],
  );
  NodeAssert.deepEqual(
    attentionRunCountGroups(groupTaskRunCounts([{ status: "completed", count: 3 }])),
    [],
    "only finished successes: no pill",
  );
});

test("thread rows treat working, finalizing and latest blocked runs as active", () => {
  const active = ["running", "blocked", "finalizing:result", "finalizing:failed"];
  const finished = ["completed", "failed", "interrupted", "stopped", "blocked:superseded"];
  NodeAssert.deepEqual(active.filter(isFinishedRunStatus), []);
  NodeAssert.deepEqual(finished.filter(isFinishedRunStatus), finished);
});
