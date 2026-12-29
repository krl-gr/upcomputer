import { describe, expect, it } from "vite-plus/test";

import {
  EMPTY_SIDE_PANEL,
  artifactTabId,
  closeOtherSidePanelTabs,
  closeSidePanelTab,
  createSidePanels,
  goBackInSidePanel,
  isSidePanelBackOnChat,
  moveSidePanelTab,
  openSidePanelArtifactTab,
  openSidePanelSurface,
  openSidePanelTaskTab,
  openSidePanelTaskTabsBehind,
  setSidePanelTabArtifact,
  setSidePanelTabTitle,
  setSidePanelTerminal,
  showSidePanelOverChat,
  showSidePanelTab,
  settleSidePanelBeside,
  shownSidePanelTab,
  taskTabId,
  type SidePanelState,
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

  it("Close others keeps the held tab alone and shows it", () => {
    const three = openSidePanelTaskTab(
      openSidePanelSurface(openSidePanelSurface(EMPTY_SIDE_PANEL, "files"), "tasks"),
      { environmentId: "env", taskId: "a" },
    );
    const kept = closeOtherSidePanelTabs(three, "tasks");
    expect(kept).toMatchObject({ tabs: [{ id: "tasks" }], active: "tasks" });
    // Nothing closed is left to go back to.
    expect(closeSidePanelTab(kept, "tasks")).toEqual(EMPTY_SIDE_PANEL);
  });

  it("a column beside the chat shows a saved chat's first tab, and a phone its messages", () => {
    const task = { environmentId: "env", taskId: "a", title: "A" };
    const saved = createSidePanels(() => [{ id: "tasks" }, { id: taskTabId(task), task }]);
    const panel = saved.read("env:chat");
    expect(shownSidePanelTab(panel, true)?.id).toBe("tasks");
    expect(shownSidePanelTab(panel, false)).toBeNull();
    // A task opened from the messages in split view is a tab of its own, and the one on screen.
    const opened = openSidePanelTaskTab(panel, { ...task, taskId: "b" });
    expect(shownSidePanelTab(opened, true)?.task?.taskId).toBe("b");
    // The first tab then counts as on screen: a tab moved in front of it does not take its place.
    const settled = settleSidePanelBeside(panel);
    expect(settled.active).toBe("tasks");
    const moved = settleSidePanelBeside(moveSidePanelTab(settled, taskTabId(task), 0));
    expect(moved.tabs[0]?.id).toBe(taskTabId(task));
    expect(shownSidePanelTab(moved, true)?.id).toBe("tasks");
    // A deleted task that is the first tab is the active one, which the check for deleted ones keeps.
    const gone = createSidePanels(() => [{ id: taskTabId(task), task }]).read("env:gone");
    expect(settleSidePanelBeside(gone).active).toBe(taskTabId(task));
    expect(settleSidePanelBeside(EMPTY_SIDE_PANEL)).toBe(EMPTY_SIDE_PANEL);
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

  it("goes back through the tabs to the chat, closing none", () => {
    const task = (taskId: string) => ({ environmentId: "env", taskId });
    const [a, b] = [taskTabId(task("a")), taskTabId(task("b"))];
    const back = (from: SidePanelState) => {
      const places: Array<string | null> = [];
      let state = from;
      while (!isSidePanelBackOnChat(state)) {
        state = goBackInSidePanel(state);
        places.push(isSidePanelBackOnChat(state) ? "chat" : state.active);
        expect(state.tabs).toBe(from.tabs);
      }
      return places;
    };
    const onTasks = showSidePanelOverChat(openSidePanelSurface(EMPTY_SIDE_PANEL, "tasks"));
    const onA = openSidePanelTaskTab(onTasks, task("a"), "tasks");
    const onB = openSidePanelTaskTab(onA, task("b"));
    expect(back(onB)).toEqual([a, "tasks", "chat"]);
    // A, B, A: each place once, so A and B do not lead back to each other.
    expect(back(openSidePanelTaskTab(onB, task("a")))).toEqual([b, "tasks", "chat"]);
    // Going back, then on to another tab, leaves out the tab gone back from.
    const files = openSidePanelSurface(goBackInSidePanel(onB), "files");
    expect(back(files)).toEqual([a, "tasks", "chat"]);
    // A tab closed in between is skipped.
    expect(back(closeSidePanelTab(onB, a))).toEqual(["tasks", "chat"]);
    // A tab opened from the chat goes back to it, whatever was open before.
    const fromChat = showSidePanelOverChat(openSidePanelTaskTab(onA, task("b")));
    expect(back(fromChat)).toEqual(["chat"]);
    // The row under the composer moves between tabs the same way.
    expect(back(showSidePanelTab(fromChat, "tasks"))).toEqual([b, "chat"]);
    // Back on the chat, the panel keeps the tab it showed last.
    expect(goBackInSidePanel(fromChat).active).toBe(b);
  });

  it("keeps a Terminal tab's shell and each chat's tabs apart", () => {
    const terminal = setSidePanelTerminal(
      openSidePanelSurface(EMPTY_SIDE_PANEL, "terminal"),
      "term-2",
    );
    expect(terminal.tabs).toEqual([{ id: "terminal", terminalId: "term-2" }]);
    const panels = createSidePanels(() => []);
    panels.update("env:a", (state) => openSidePanelSurface(state, "tasks"));
    expect(panels.read("env:a").active).toBe("tasks");
    expect(panels.read("env:b")).toBe(EMPTY_SIDE_PANEL);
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
    const panels = createSidePanels(() => []);
    panels.update("env:limits", () => moved);
    expect(panels.read("env:limits")).toBe(moved);
    expect(panels.read("env:other").tabs).not.toContainEqual({ id: "limits" });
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

    // Its computer turns out to be another one: the tab moves there, or gives way to one it has.
    const found = { environmentId: "other", artifactId: "a1", title: "Metrics" };
    const next = artifactTabId(found);
    const moved = setSidePanelTabArtifact(again, id, found);
    expect(moved.tabs[1]).toEqual({ id: next, opener: "artifacts", artifact: found });
    expect(moved.active).toBe(next);
    const reopened = openSidePanelArtifactTab(moved, artifact);
    expect(reopened.tabs).toHaveLength(4);
    expect(setSidePanelTabArtifact(reopened, id, found)).toEqual(moved);
  });
});

describe("tabs kept on the phone", () => {
  it("come back in their order with none on screen, minus views this version lacks", () => {
    const task = { environmentId: "env", taskId: "t1", title: "Fix login" };
    const artifact = { environmentId: "env", artifactId: "a1" };
    const saved = [
      { id: taskTabId(task), opener: "tasks", task },
      { id: "retired" },
      { id: "terminal" },
      { id: artifactTabId(artifact), artifact },
    ];
    expect(createSidePanels(() => saved).read("env:bot")).toEqual({
      tabs: [saved[0], saved[2], saved[3]],
      active: null,
      visited: [],
    });
  });

  it("go with their computer when it is removed, in its chats and in others", () => {
    const task = (environmentId: string) => ({ environmentId, taskId: "t1", title: "Fix login" });
    const tabs = ["gone", "kept"].map((env) => ({ id: taskTabId(task(env)), task: task(env) }));
    let saved: typeof tabs = tabs;
    const panels = createSidePanels(() => saved);
    for (const threadKey of ["gone:bot", "kept:bot"])
      panels.update(threadKey, (state) => showSidePanelTab(state, tabs[0]!.id));

    saved = [];
    panels.forget("gone");

    expect(panels.read("gone:bot")).toEqual(EMPTY_SIDE_PANEL);
    expect(panels.read("kept:bot")).toMatchObject({ tabs: [tabs[1]], active: tabs[1]!.id });
  });
});
