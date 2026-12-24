import { describe, expect, it } from "vite-plus/test";

import {
  EMPTY_SIDE_PANEL,
  closeSidePanelTab,
  isSidePanelBackOnChat,
  moveSidePanelTab,
  openSidePanelArtifactTab,
  openSidePanelSurface,
  openSidePanelTaskTab,
  openSidePanelTaskTabsBehind,
  readSidePanel,
  setSidePanelTabTitle,
  setSidePanelTerminal,
  showSidePanelOverChat,
  showSidePanelTab,
  taskTabId,
  updateSidePanel,
} from "./sidePanelState";

describe("side panel tabs", () => {
  it("opens each view once and shows its tab when opened again", () => {
    const two = openSidePanelSurface(openSidePanelSurface(EMPTY_SIDE_PANEL, "files"), "diff");
    expect(two).toMatchObject({ tabs: [{ id: "files" }, { id: "diff" }], active: "diff" });
    const again = openSidePanelSurface({ ...two, active: null }, "files");
    expect(again).toMatchObject({ tabs: two.tabs, active: "files" });
  });

  it("with no tab known from before, closing the tab on screen shows its right neighbour, then its left, then the new tab", () => {
    const three = {
      ...EMPTY_SIDE_PANEL,
      tabs: [{ id: "files" as const }, { id: "diff" as const }, { id: "terminal" as const }],
    };
    const middle = closeSidePanelTab({ ...three, active: "diff" }, "diff");
    expect(middle.active).toBe("terminal");
    const last = closeSidePanelTab(middle, "terminal");
    expect(last).toEqual({ tabs: [{ id: "files" }], active: "files", visited: [] });
    expect(closeSidePanelTab(last, "files")).toEqual(EMPTY_SIDE_PANEL);
    expect(closeSidePanelTab({ ...three, active: "files" }, "terminal").active).toBe("files");
  });

  it("closing the tab on screen goes back to the tab shown before it", () => {
    const task = (taskId: string) => ({ environmentId: "env", taskId });
    const [a, b] = [taskTabId(task("a")), taskTabId(task("b"))];
    const tasks = openSidePanelSurface(openSidePanelSurface(EMPTY_SIDE_PANEL, "files"), "tasks");
    const both = openSidePanelTaskTab(openSidePanelTaskTab(tasks, task("a"), "tasks"), task("b"));
    // Moving tabs changes no visit.
    const backOnA = moveSidePanelTab(showSidePanelTab(both, a), b, 0);
    const closedA = closeSidePanelTab(backOnA, a);
    expect(closedA.active).toBe(b);
    expect(closeSidePanelTab(closedA, b).active).toBe("tasks");
    // Closing a tab not on screen keeps the one that is.
    expect(closeSidePanelTab(backOnA, b).active).toBe(a);
    // Closing tabs one after another skips the closed ones.
    const closedTasks = closeSidePanelTab(closeSidePanelTab(backOnA, "tasks"), a);
    expect(closedTasks.active).toBe(b);
    expect(closeSidePanelTab(closedTasks, b).active).toBe("files");
  });

  it("does not count tabs opened behind the one on screen as visits", () => {
    const task = (taskId: string) => ({ environmentId: "env", taskId });
    const tasks = openSidePanelSurface(openSidePanelSurface(EMPTY_SIDE_PANEL, "files"), "tasks");
    const a = openSidePanelTaskTab(tasks, task("a"), "tasks");
    const behind = openSidePanelTaskTabsBehind(a, [task("b"), task("c")], "tasks");
    expect(behind.active).toBe(taskTabId(task("a")));
    expect(behind.visited).toEqual(a.visited);
    // Without the visits, its right neighbour, task B, would show.
    expect(closeSidePanelTab(behind, taskTabId(task("a"))).active).toBe("tasks");
  });

  it("closing a tab opened from a bot chat goes back to the chat", () => {
    const task = (taskId: string) => ({ environmentId: "env", taskId });
    const [a, b] = [taskTabId(task("a")), taskTabId(task("b"))];
    const tasks = showSidePanelOverChat(openSidePanelSurface(EMPTY_SIDE_PANEL, "tasks"));
    const onA = openSidePanelTaskTab(tasks, task("a"), "tasks");
    // Back on the chat, then a link in it opens task B.
    const onB = showSidePanelOverChat(openSidePanelTaskTab(onA, task("b")));
    expect(isSidePanelBackOnChat(onB)).toBe(false);
    const closedB = closeSidePanelTab(onB, b);
    expect(isSidePanelBackOnChat(closedB)).toBe(true);
    // The panel keeps the tab shown last for when it opens again.
    expect(closedB.active).toBe(a);
    // Opened again from the chat, closing A goes back to the chat, not to Tasks.
    const closedA = closeSidePanelTab(showSidePanelOverChat(closedB), a);
    expect(isSidePanelBackOnChat(closedA)).toBe(true);
    expect(closedA.active).toBe("tasks");
    // A tab the person went to from another tab goes back to that tab.
    expect(isSidePanelBackOnChat(closeSidePanelTab(onA, a))).toBe(false);
    expect(closeSidePanelTab(onA, a).active).toBe("tasks");
  });

  it("keeps a Terminal tab's shell and each chat's tabs apart", () => {
    const terminal = setSidePanelTerminal(
      openSidePanelSurface(EMPTY_SIDE_PANEL, "terminal"),
      "term-2",
    );
    expect(terminal.tabs).toEqual([{ id: "terminal", terminalId: "term-2" }]);
    updateSidePanel("env:a", (state) => openSidePanelSurface(state, "tasks"));
    expect(readSidePanel("env:a").active).toBe("tasks");
    expect(readSidePanel("env:b")).toBe(EMPTY_SIDE_PANEL);
  });

  it("puts tasks opened from Tasks after it, in the order they were opened", () => {
    const task = (taskId: string) => ({ environmentId: "env", taskId });
    const ids = (state: typeof EMPTY_SIDE_PANEL) => state.tabs.map((tab) => tab.id);
    const views = ["files", "tasks", "terminal"].reduce(
      (state, surface) => openSidePanelSurface(state, surface as "files"),
      EMPTY_SIDE_PANEL,
    );
    const first = openSidePanelTaskTab(views, task("a"), "tasks");
    const second = openSidePanelTaskTab(first, task("b"), "tasks");
    expect(ids(second)).toEqual([
      "files",
      "tasks",
      taskTabId(task("a")),
      taskTabId(task("b")),
      "terminal",
    ]);
    expect(second.active).toBe(taskTabId(task("b")));
    // Another way in goes to the end; a task with a tab only shows it.
    const other = openSidePanelTaskTab(second, task("c"));
    expect(ids(other).at(-1)).toBe(taskTabId(task("c")));
    const again = openSidePanelTaskTab({ ...other, active: "files" }, task("a"), "tasks");
    expect(ids(again)).toEqual(ids(other));
    expect(again.active).toBe(taskTabId(task("a")));
  });

  it("moves a tab to a new place", () => {
    const three = ["files", "diff", "terminal"].reduce(
      (state, surface) => openSidePanelSurface(state, surface as "files"),
      EMPTY_SIDE_PANEL,
    );
    expect(moveSidePanelTab(three, "terminal", 0).tabs.map((tab) => tab.id)).toEqual([
      "terminal",
      "files",
      "diff",
    ]);
    expect(moveSidePanelTab(three, "files", 5).tabs.map((tab) => tab.id)).toEqual([
      "diff",
      "terminal",
      "files",
    ]);
    expect(moveSidePanelTab(three, "diff", 1)).toBe(three);
  });

  it("keeps the Limits tab like any view: opened once, moved, closed and kept per chat", () => {
    const ids = (state: typeof EMPTY_SIDE_PANEL) => state.tabs.map((tab) => tab.id);
    const views = ["tasks", "planner"].reduce(
      (state, surface) => openSidePanelSurface(state, surface as "tasks"),
      EMPTY_SIDE_PANEL,
    );
    const limits = openSidePanelSurface(views, "limits");
    expect(ids(limits)).toEqual(["tasks", "planner", "limits"]);
    expect(limits.active).toBe("limits");
    expect(openSidePanelSurface({ ...limits, active: "tasks" }, "limits")).toEqual(limits);
    const moved = moveSidePanelTab(limits, "limits", 0);
    expect(ids(moved)).toEqual(["limits", "tasks", "planner"]);
    expect(closeSidePanelTab(moved, "limits")).toMatchObject({
      tabs: [{ id: "tasks" }, { id: "planner" }],
      active: "planner",
    });
    updateSidePanel("env:limits", () => moved);
    expect(readSidePanel("env:limits")).toBe(moved);
    expect(readSidePanel("env:other").tabs).not.toContainEqual({ id: "limits" });
  });

  it("gives an artifact one tab after its list, whose title a link without one keeps", () => {
    const listed = openSidePanelSurface(
      openSidePanelSurface(EMPTY_SIDE_PANEL, "artifacts"),
      "limits",
    );
    const artifact = { environmentId: "env", artifactId: "a1" };
    const opened = openSidePanelArtifactTab(listed, artifact, "artifacts");
    const id = opened.active!;
    expect(opened.tabs.map((tab) => tab.id)).toEqual(["artifacts", id, "limits"]);
    const titled = setSidePanelTabTitle(opened, id, "Metrics");
    const again = openSidePanelArtifactTab({ ...titled, active: "limits" }, artifact);
    expect(again.active).toBe(id);
    expect(again.tabs).toHaveLength(3);
    expect(again.tabs[1]?.artifact?.title).toBe("Metrics");
  });
});
