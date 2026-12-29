import { ThreadId } from "@t3tools/contracts/baseSchemas";
import { describe, expect, it } from "vite-plus/test";
import {
  aggregateGroupRunCounts,
  filterGroupArtifacts,
  filterGroupTasks,
  hasGroupBlockedOrFailedRun,
  resolveUpcomputerGroupDot,
  selectCollapsedHeaderSignals,
} from "./threadGroupUpcomputer";

describe("group worker runs", () => {
  it("sums each member once by raw status in badge order across machines", () => {
    const counts = new Map([
      [
        "local:a",
        [
          { status: "completed", count: 3 },
          { status: "blocked", count: 1 },
          { status: "running", count: 2 },
          { status: "finalizing:result", count: 1 },
        ],
      ],
      [
        "remote:a",
        [
          { status: "failed", count: 1 },
          { status: "approval", count: 2 },
          { status: "running", count: 4 },
          { status: "blocked:superseded", count: 1 },
          { status: "completed", count: 1 },
        ],
      ],
      ["local:b", [{ status: "failed", count: 8 }]],
    ]);
    expect(aggregateGroupRunCounts(["local:a", "missing", "remote:a", "local:a"], counts)).toEqual([
      { status: "running", count: 6 },
      { status: "approval", count: 2 },
      { status: "finalizing:result", count: 1 },
      { status: "failed", count: 1 },
      { status: "blocked", count: 1 },
      { status: "blocked:superseded", count: 1 },
      { status: "completed", count: 4 },
    ]);
  });

  it("raises the dot for blocked and failed runs while preserving attention and approvals", () => {
    for (const status of ["blocked", "failed", "finalizing:failed"]) {
      const runs = [{ status, count: 1 }];
      expect(hasGroupBlockedOrFailedRun(runs)).toBe(true);
      expect(resolveUpcomputerGroupDot("working", runs)).toBe("failed");
      expect(resolveUpcomputerGroupDot("attention", runs)).toBe("attention");
      expect(resolveUpcomputerGroupDot(null, [...runs, { status: "approval", count: 1 }])).toBe(
        "attention",
      );
    }
    const history = [
      { status: "blocked:superseded", count: 2 },
      { status: "completed", count: 1 },
    ];
    expect(hasGroupBlockedOrFailedRun(history)).toBe(false);
    expect(resolveUpcomputerGroupDot("unread", history)).toBe("unread");
    expect(resolveUpcomputerGroupDot(null, [])).toBeNull();
  });
});

it("fills at most three collapsed header slots in priority order", () => {
  const heading = {
    dot: "attention",
    runCounts: [
      { status: "approval", count: 2 },
      { status: "running", count: 4 },
    ],
    pullRequestCount: 3,
    sharedWakeAt: "2026-12-30T09:00:00-08:00",
    count: 5,
  } as const;
  expect(selectCollapsedHeaderSignals(heading)).toEqual(["dot", "runCounts", "pullRequestCount"]);
  const quiet = { ...heading, dot: null, runCounts: [] };
  expect(selectCollapsedHeaderSignals({ ...quiet, needsYouCount: 1 })).toEqual([
    "runCounts",
    "pullRequestCount",
    "sharedWakeAt",
  ]);
  expect(selectCollapsedHeaderSignals(quiet)).toEqual([
    "pullRequestCount",
    "sharedWakeAt",
    "count",
  ]);
  expect(
    selectCollapsedHeaderSignals({ ...quiet, pullRequestCount: 0, sharedWakeAt: null }),
  ).toEqual(["count"]);
});

it("keeps only tasks and artifacts sourced from members, in their original order", () => {
  const a = ThreadId.make("a");
  const b = ThreadId.make("b");
  const ids = new Set([a, b]);
  const rows = [
    { sourceThreadId: b },
    { sourceThreadId: ThreadId.make("other"), rootThreadId: a },
    { sourceThreadId: null },
    { sourceThreadId: a },
  ];
  expect(filterGroupTasks(rows, ids)).toEqual([rows[0], rows[3]]);
  expect(filterGroupArtifacts(rows, ids)).toEqual([rows[0], rows[3]]);
  expect(filterGroupArtifacts(rows, new Set())).toEqual([]);
});
