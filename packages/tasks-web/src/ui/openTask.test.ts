import { EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";
import { describe, expect, it } from "vite-plus/test";

import {
  hostRightPanel,
  selectActiveRightPanelSurface,
  selectThreadRightPanelState,
  useRightPanelStore,
} from "../../../../apps/web/src/rightPanelStore.ts";
import { openTaskInPanel, openTaskTab, openTaskTabsBehind } from "./openTask.ts";

const environmentId = EnvironmentId.make("environment-1");
const chat = { environmentId, threadId: ThreadId.make("open-task-chat") };
const sideChat = { environmentId, threadId: ThreadId.make("open-task-side-chat") };

describe("opening a task beside a chat", () => {
  it("opens the task as a tab, in the panel a side chat shares with its parent", () => {
    const unhost = hostRightPanel(sideChat, chat);
    try {
      openTaskInPanel(sideChat, environmentId, "task-1");

      const panels = useRightPanelStore.getState().byThreadKey;
      expect(selectActiveRightPanelSurface(panels, chat)).toEqual(
        expect.objectContaining({
          kind: "feature",
          featureSurfaceId: `tasks.task:${environmentId}:task-1`,
        }),
      );

      openTaskInPanel(chat, environmentId, "task-2");
      expect(
        selectActiveRightPanelSurface(useRightPanelStore.getState().byThreadKey, chat),
      ).toEqual(
        expect.objectContaining({ featureSurfaceId: `tasks.task:${environmentId}:task-2` }),
      );
    } finally {
      unhost();
      useRightPanelStore.getState().closeAllSurfaces(chat);
    }
  });
});

describe("a task as a side-panel tab of its own", () => {
  const panel = { environmentId, threadId: ThreadId.make("task-tabs-chat") };
  const tabs = () =>
    selectThreadRightPanelState(useRightPanelStore.getState().byThreadKey, panel).surfaces.flatMap(
      (surface) => (surface.kind === "feature" ? [surface.featureSurfaceId] : []),
    );
  const active = () =>
    selectActiveRightPanelSurface(useRightPanelStore.getState().byThreadKey, panel);

  it("opens and shows the task, and a task opened again keeps its one tab", () => {
    try {
      openTaskTab(panel, { key: "env:task-1", title: "First" });
      openTaskTab(panel, { key: "env:task-2", title: "Second" });
      openTaskTab(panel, { key: "env:task-1", title: "First" });

      expect(tabs()).toEqual(["tasks.task:env:task-1", "tasks.task:env:task-2"]);
      expect(active()).toEqual(
        expect.objectContaining({ featureSurfaceId: "tasks.task:env:task-1" }),
      );
    } finally {
      useRightPanelStore.getState().closeAllSurfaces(panel);
    }
  });

  it("opens a group's tasks behind the tab on screen", () => {
    try {
      useRightPanelStore.getState().openFeature(panel, "tasks.workers");
      openTaskTabsBehind(panel, [{ key: "env:task-3" }, { key: "env:task-4" }]);

      expect(tabs()).toEqual(["tasks.workers", "tasks.task:env:task-3", "tasks.task:env:task-4"]);
      expect(active()).toEqual(expect.objectContaining({ featureSurfaceId: "tasks.workers" }));
    } finally {
      useRightPanelStore.getState().closeAllSurfaces(panel);
    }
  });
});
