import { mSource as m } from "gt-react-native";
import { describe, expect, it } from "vite-plus/test";

import { taskRunCounts, taskRunPresentation } from "./taskPresentation";

describe("task run counts", () => {
  it("merges runs by state in the desktop's badge order and drops empty ones", () => {
    expect(
      taskRunCounts(
        [
          { status: "completed", count: 3 },
          { status: "finalizing:result", count: 1 },
          { status: "running", count: 1 },
          { status: "finalizing:stopped", count: 2 },
          { status: "failed", count: 0 },
        ],
        m,
      ).map((count) => [count.label, count.count, count.status]),
    ).toEqual([
      ["Working", 1, "running"],
      ["Finalizing", 3, "finalizing:result"],
      ["Completed", 3, "completed"],
    ]);
  });

  it("shows a blocked run as Blocked unless its task asks the person", () => {
    const counts = [
      { status: "blocked", count: 1 },
      { status: "blocked:superseded", count: 2 },
    ];
    const labels = (taskStatus?: string) =>
      taskRunCounts(counts, m, taskStatus).map((count) => [count.label, count.count]);
    // A thread's counts span tasks and know no task status.
    expect(labels()).toEqual([["Blocked", 3]]);
    expect(labels("Blocked")).toEqual([["Blocked", 3]]);
    expect(labels("Needs You")).toEqual([
      ["Awaiting input", 1],
      ["Blocked", 2],
    ]);
    expect(taskRunPresentation("blocked", m)?.label).toBe("Blocked");
    expect(taskRunPresentation("blocked", m, "needs you")?.label).toBe("Awaiting input");
    expect(taskRunPresentation("blocked", m, "In Progress")?.icon).toBe("alert");
  });
});
