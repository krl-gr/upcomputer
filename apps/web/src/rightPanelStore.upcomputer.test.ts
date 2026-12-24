import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import { type EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import {
  migratePersistedRightPanelState,
  selectThreadPanelVisibility,
  useRightPanelStore,
} from "./rightPanelStore";

// Unit tests see core with upstream's surfaces; the details card's default
// belongs to the UpComputer product's `threadDetailsCard` surface.
vi.mock("./product/productFlags", async (importOriginal) => {
  const { UPCOMPUTER_PRODUCT_SURFACES } = await import("@t3tools/shared/productFlags");
  return {
    ...(await importOriginal<typeof import("./product/productFlags")>()),
    productSurface: (surface: keyof typeof UPCOMPUTER_PRODUCT_SURFACES) =>
      UPCOMPUTER_PRODUCT_SURFACES[surface],
  };
});

const refA = scopeThreadRef("env-1" as EnvironmentId, ThreadId.make("thread-A"));
const refB = scopeThreadRef("env-1" as EnvironmentId, ThreadId.make("thread-B"));

const visibility = (ref: typeof refA) =>
  selectThreadPanelVisibility(useRightPanelStore.getState().threadPanelVisibilityByThreadKey, ref);

beforeEach(() => {
  useRightPanelStore.setState({
    byThreadKey: {},
    threadPanelVisibilityByThreadKey: {},
    userActionRevisionByThreadKey: {},
    closeRevisionByThreadKey: {},
  });
});

describe("thread details card under the UpComputer product", () => {
  it("is closed in every thread until the user opens it in one", () => {
    expect(visibility(refA)).toEqual({ inlineOpen: false, popoverOpen: false });
    useRightPanelStore.getState().toggleThreadPanel(refA, "inline");
    expect(visibility(refA)).toEqual({ inlineOpen: true, popoverOpen: false });
    expect(visibility(refB)).toEqual({ inlineOpen: false, popoverOpen: false });
    useRightPanelStore.getState().toggleThreadPanel(refA, "inline");
    expect(useRightPanelStore.getState().threadPanelVisibilityByThreadKey).toEqual({});
  });

  it("persists the threads where it is open, and old closed entries stay closed", async () => {
    useRightPanelStore.getState().toggleThreadPanel(refA, "inline");
    const { storage, name } = useRightPanelStore.persist.getOptions();
    const persisted = await storage!.getItem(name!);
    expect(persisted?.state).toMatchObject({
      threadPanelVisibilityByThreadKey: {
        "env-1:thread-A": { inlineOpen: true, popoverOpen: false },
      },
    });
    useRightPanelStore.setState(useRightPanelStore.getInitialState());
    await storage!.setItem(name!, persisted!);
    await useRightPanelStore.persist.rehydrate();
    expect(visibility(refA)).toEqual({ inlineOpen: true, popoverOpen: false });
    expect(visibility(refB)).toEqual({ inlineOpen: false, popoverOpen: false });

    // Upstream stored the closed threads; closed is the default now.
    expect(
      migratePersistedRightPanelState({
        threadPanelVisibilityByThreadKey: {
          "env-1:thread-A": { inlineOpen: false, popoverOpen: false },
          "env-1:thread-B": { inlineOpen: true, popoverOpen: true },
        },
      }).threadPanelVisibilityByThreadKey,
    ).toEqual({ "env-1:thread-B": { inlineOpen: true, popoverOpen: false } });
  });

  it("does not open inline when the right panel closes over an open popover", () => {
    const store = useRightPanelStore.getState();
    store.open(refA, "diff");
    store.setThreadPanelOpen(refA, "popover", true);
    store.close(refA);
    expect(visibility(refA)).toEqual({ inlineOpen: false, popoverOpen: true });
  });
});

describe("closing the tab on screen", () => {
  const panel = () => useRightPanelStore.getState().byThreadKey["env-1:thread-A"];
  const task = (id: string) => `feature:tasks.task:env-1:${id}` as const;
  const openTasks = () => {
    const store = useRightPanelStore.getState();
    store.open(refA, "diff");
    store.openFeature(refA, "tasks");
    store.openFeature(refA, "tasks.task:env-1:a");
    store.openFeature(refA, "tasks.task:env-1:b");
  };

  it("goes back to the tab shown before it, whatever their order", () => {
    openTasks();
    const store = useRightPanelStore.getState();
    store.activateSurface(refA, task("a"));
    store.moveSurface(refA, task("b"), 0);
    store.closeSurface(refA, task("a"));
    expect(panel()?.activeSurfaceId).toBe(task("b"));
    store.closeSurface(refA, task("b"));
    expect(panel()?.activeSurfaceId).toBe("feature:tasks");
    // Closing a tab not on screen keeps the one that is.
    store.closeSurface(refA, "diff");
    expect(panel()?.activeSurfaceId).toBe("feature:tasks");
  });

  it("skips tabs opened behind it", () => {
    const store = useRightPanelStore.getState();
    store.open(refA, "diff");
    store.openFeature(refA, "tasks.task:env-1:a");
    store.reconcileBrowserSurfaces(refA, ["background"]);
    expect(panel()?.activeSurfaceId).toBe(task("a"));
    // By place, the browser tab after it would show.
    store.closeSurface(refA, task("a"));
    expect(panel()?.activeSurfaceId).toBe("diff");
  });

  it("closing several tabs at once shows the latest earlier tab still open", () => {
    openTasks();
    const store = useRightPanelStore.getState();
    store.activateSurface(refA, task("a"));
    store.closeSurfaces(refA, [task("a"), task("b")]);
    expect(panel()?.activeSurfaceId).toBe("feature:tasks");
    expect(panel()?.surfaces.map((surface) => surface.id)).toEqual(["diff", "feature:tasks"]);
  });

  it("shows the tab in its place when no earlier one is known, as after a start", () => {
    useRightPanelStore.setState({
      byThreadKey: {
        "env-1:thread-A": {
          isOpen: true,
          activeSurfaceId: task("a"),
          surfaces: [
            { id: "diff", kind: "diff" },
            { id: task("a"), kind: "feature", featureSurfaceId: "tasks.task:env-1:a" },
            { id: task("b"), kind: "feature", featureSurfaceId: "tasks.task:env-1:b" },
          ],
        },
      },
    });
    useRightPanelStore.getState().closeSurface(refA, task("a"));
    expect(panel()?.activeSurfaceId).toBe(task("b"));
  });

  it("counts the tab a saved panel shows as shown before the next one", () => {
    useRightPanelStore.setState({
      byThreadKey: {
        "env-1:thread-A": {
          isOpen: true,
          activeSurfaceId: "diff",
          surfaces: [
            { id: "diff", kind: "diff" },
            { id: task("a"), kind: "feature", featureSurfaceId: "tasks.task:env-1:a" },
            { id: task("b"), kind: "feature", featureSurfaceId: "tasks.task:env-1:b" },
          ],
        },
      },
    });
    const store = useRightPanelStore.getState();
    store.activateSurface(refA, task("a"));
    store.closeSurface(refA, task("a"));
    expect(panel()?.activeSurfaceId).toBe("diff");
  });
});
