import { DEFAULT_RESOLVED_KEYBINDINGS } from "@t3tools/shared/keybindings";
import type { ComponentProps } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vite-plus/test";

// The jsdom test environment cannot load this repo's test setup (it imports
// `node:sea`), so the DOM is installed by hand before React loads.
const dom = await vi.hoisted(async () => {
  // @ts-expect-error jsdom ships no type declarations and this repo has no @types/jsdom.
  const { JSDOM } = await import("jsdom");
  const { window } = new JSDOM("<!doctype html><html><body></body></html>", {
    url: "http://localhost/",
    pretendToBeVisual: true,
  });
  const source = window as unknown as Record<string, unknown>;
  // Node's own event classes cannot be dispatched on jsdom nodes.
  const replaced = new Set(["navigator", "Event", "CustomEvent", "EventTarget", "KeyboardEvent"]);
  for (const key of Object.getOwnPropertyNames(window)) {
    if (replaced.has(key) || !(key in globalThis)) {
      Object.defineProperty(globalThis, key, { configurable: true, value: source[key] });
    }
  }
  Object.defineProperty(globalThis, "window", { configurable: true, value: window });
  // The router listens on the global object, where jsdom's window methods are not copied.
  globalThis.addEventListener = window.addEventListener.bind(window);
  // The tab strip and the planner measure themselves and the menus wait for
  // animations; jsdom has neither. `resize` reports a new width to every observer.
  // Each observer keeps its targets: the shared observer in `observeResize`
  // routes entries by `entry.target`.
  const observers = new Map<ResizeObserverCallback, Set<Element>>();
  globalThis.ResizeObserver = class {
    readonly callback: ResizeObserverCallback;
    constructor(callback: ResizeObserverCallback) {
      this.callback = callback;
    }
    observe(target: Element) {
      const targets = observers.get(this.callback) ?? new Set<Element>();
      targets.add(target);
      observers.set(this.callback, targets);
    }
    unobserve(target: Element) {
      observers.get(this.callback)?.delete(target);
    }
    disconnect() {
      observers.delete(this.callback);
    }
  } as unknown as typeof ResizeObserver;
  window.ResizeObserver = globalThis.ResizeObserver;
  window.Element.prototype.getAnimations ??= () => [];
  window.Element.prototype.scrollIntoView ??= () => {};
  // Media queries see a narrow window.
  window.matchMedia ??= (query: string) => ({
    matches: false,
    media: query,
    addEventListener() {},
    removeEventListener() {},
  });
  const resize = (width: number) => {
    for (const [callback, targets] of observers) {
      const entries = [...targets].map(
        (target) => ({ target, contentRect: { width, height: 0 } }) as ResizeObserverEntry,
      );
      callback(entries, {} as ResizeObserver);
    }
  };
  return { resize };
});

const { act } = await import("react");
const { createRoot } = await import("react-dom/client");
type Root = import("react-dom/client").Root;
const { RightPanelTabs } = await import("../components/RightPanelTabs");
const { ProductRightPanelSurface, ProductRoutePage, ProductSidebarNavigation } =
  await import("./ProductSlots");
const { RightPanelSurfacesSettingsSection } = await import("./RightPanelSurfacesSettingsSection");
const { SidebarPlannerSettingsSection } = await import("./SidebarPlannerSettingsSection");
const { createMemoryHistory, createRootRoute, createRouter, RouterProvider } =
  await import("@tanstack/react-router");
const { useProductPanelSurfacePaletteItems } = await import("./useProductPanelSurfacePaletteItems");
const { SidebarProvider } = await import("../components/ui/sidebar");

// The UpComputer product, with or without the Tasks feature composed in.
const product = vi.hoisted(() => ({ tasks: true }));
vi.mock("./productEntry", async () => {
  const { composeExperimentalWebFeatures } = await import("./WebProduct");
  const { TASKS_WEB_FEATURE } = await import("@t3tools/tasks-web/feature");
  const { UPCOMPUTER_PRODUCT_FLAGS, UPCOMPUTER_PRODUCT_SURFACES } =
    await import("@t3tools/shared/productFlags");
  const options = { flags: UPCOMPUTER_PRODUCT_FLAGS, surfaces: UPCOMPUTER_PRODUCT_SURFACES };
  const withTasks = composeExperimentalWebFeatures([TASKS_WEB_FEATURE], options);
  const core = composeExperimentalWebFeatures([], options);
  return {
    WEB_PRODUCT: {
      ...withTasks,
      get rightPanelSurfaces() {
        return (product.tasks ? withTasks : core).rightPanelSurfaces;
      },
    },
  };
});

// The command palette's thread, beside which its panel entries open.
vi.mock("../hooks/useThreadRouteTarget", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../hooks/useThreadRouteTarget")>()),
  useThreadRouteTarget: () => ({
    kind: "server",
    threadRef: { environmentId: "local", threadId: "thread" },
  }),
}));

// One environment with a Tasks server holding a routine and a task in Health and in Life OS.
const tasksServer = vi.hoisted(() => {
  const at = "2026-10-11T10:00:00.000Z";
  const row = (id: string, projectId: string, kind: "task" | "routine") => ({
    id,
    rank: id,
    projectId,
    title: id,
    description: "",
    output: null,
    status: "To Do",
    priority: null,
    createdBy: "person",
    assigneeAgentRunId: null,
    sourceThreadId: null,
    sourceRunId: null,
    rootThreadId: null,
    parentTaskId: null,
    parentRunId: null,
    metadata: null,
    tags: [],
    createdAt: at,
    updatedAt: at,
    archivedAt: null,
    notBefore: null,
    triggerChangedAt: at,
    audience: "person",
    kind,
    runCounts: [],
  });
  const rows = [
    row("Health routine", "health", "routine"),
    row("Life OS routine", "life-os", "routine"),
    row("Health task", "health", "task"),
    row("Life OS task", "life-os", "task"),
  ];
  interface ListInput {
    readonly projectId?: string;
    readonly kind?: string;
    readonly status?: string;
  }
  const pageInputs: ListInput[] = [];
  const matching = (input: ListInput) =>
    rows.filter(
      (task) =>
        (input.projectId === undefined || task.projectId === input.projectId) &&
        (input.kind === undefined || task.kind === input.kind) &&
        (input.status === undefined || task.status === input.status),
    );
  const tasks = new Proxy(
    {
      page: async (input: ListInput) => {
        pageInputs.push(input);
        return { tasks: matching(input), nextCursor: null, statuses: ["To Do"] };
      },
      statusCounts: async (input: ListInput) => {
        const count = matching({ ...input, status: "To Do" }).length;
        return { counts: count > 0 ? [{ status: "To Do", count }] : [] };
      },
      getListSettings: async () => ({
        groupByStatus: true,
        statusGroupOrder: [],
        statusGroupOpen: {},
      }),
      scheduleRange: async () => ({ entries: [], tasks: [] }),
      scheduleProgress: async () => ({ progress: [] }),
      // Like the server, a subscription starts with a sync.
      subscribe: (listener: (change: unknown) => void) => {
        queueMicrotask(() =>
          listener({
            kind: "sync",
            sequence: 1,
            taskIds: [],
            listChanged: true,
            runsChanged: false,
            rootThreadIds: [],
          }),
        );
        return () => undefined;
      },
    } as Record<string, unknown>,
    { get: (target, key: string) => target[key] ?? (async () => ({})) },
  );
  // A second environment whose server has no planner, for tests that turn it on.
  const second = { on: false, environmentId: "remote" };
  return { client: { tasks }, pageInputs, second };
});

vi.mock("../../../../packages/tasks-web/src/environmentApi.ts", async () => {
  const { resolveTasksWebAccess } = await import("@t3tools/tasks-web/rpc");
  return {
    readTasksWebAccess: () => resolveTasksWebAccess({ availability: "enabled" }),
    readTasksWebClient: () => tasksServer.client,
    subscribeTasksWebAccess: () => () => undefined,
    readPlannerAvailability: () => "enabled",
    usePlannerAvailability: (environmentId: string | null) =>
      tasksServer.second.on && environmentId === tasksServer.second.environmentId
        ? "unavailable"
        : "enabled",
    useTasksWebAccessRevision: () => 0,
  };
});

vi.mock("../../../../packages/tasks-web/src/ui/useWorkspaceData.ts", async () => {
  const { resolveTasksWebAccess } = await import("@t3tools/tasks-web/rpc");
  const environmentId = "local";
  const project = (id: string, name: string) => ({
    environmentId,
    id,
    name,
    workspaceRoot: `/projects/${id}`,
    favicon: { environmentId, id, workspaceRoot: `/projects/${id}` },
  });
  const projects = [project("life-os", "Life OS"), project("health", "Health")];
  const data = {
    taskTargets: [
      {
        environmentId,
        client: tasksServer.client,
        access: resolveTasksWebAccess({ availability: "enabled" }),
        projectNameById: new Map(projects.map((item) => [item.id, item.name])),
      },
    ],
    projects,
    agentProjects: [],
    tasks: { tasks: [], statuses: [] },
    agents: { agents: [], runs: [] },
    tasksStatus: "ready",
    agentsStatus: "ready",
    getClient: () => tasksServer.client,
    canMutateTasks: () => true,
    canMutateAgents: () => true,
    reload: () => undefined,
  };
  const groups = projects.map((item) => ({
    ...item,
    projectKey: item.id,
    displayName: item.name,
    groupedProjectCount: 1,
    environmentPresence: "local-only",
    allRemoteMembersAreDesktopLocal: false,
    allRemoteMembersAreWsl: false,
    memberProjects: [item],
    memberProjectRefs: [{ environmentId, projectId: item.id }],
    remoteEnvironmentLabels: [],
  }));
  const withSecond = {
    ...data,
    taskTargets: [
      ...data.taskTargets,
      { ...data.taskTargets[0]!, environmentId: tasksServer.second.environmentId },
    ],
  };
  return {
    useTasksWorkspaceData: () => (tasksServer.second.on ? withSecond : data),
    useSidebarProjectSnapshots: () => groups,
  };
});

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
let container: HTMLDivElement | null = null;

afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
  root = null;
  container = null;
  product.tasks = true;
  window.localStorage.clear();
  tasksServer.pageInputs.length = 0;
  tasksServer.second.on = false;
});

const previewSurface = {
  id: "browser:tab-1" as const,
  kind: "preview" as const,
  resourceId: "tab-1",
};
const tasksSurface = {
  id: "feature:tasks" as const,
  kind: "feature" as const,
  featureSurfaceId: "tasks",
};

function renderPanel(
  surfaces: ComponentProps<typeof RightPanelTabs>["surfaces"],
  onAddFeatureSurface: ((featureSurfaceId: string) => void) | undefined,
) {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  act(() =>
    root!.render(
      <RightPanelTabs
        mode="inline"
        keybindings={DEFAULT_RESOLVED_KEYBINDINGS}
        getShortcutContext={() => ({
          terminalFocus: false,
          terminalOpen: false,
          previewFocus: false,
          previewOpen: false,
          isWeb: true,
          isDesktop: false,
        })}
        surfaces={surfaces}
        environmentId={null}
        activeSurfaceId={surfaces[0]?.id ?? null}
        pendingSurfaceIds={new Set()}
        previewSessions={{}}
        desktopByTabId={{}}
        terminalLabelsById={new Map()}
        onActivate={() => undefined}
        onCloseSurface={() => undefined}
        onCloseOtherSurfaces={() => undefined}
        onCloseSurfacesToRight={() => undefined}
        onCloseAllSurfaces={() => undefined}
        onCloseSelectedSurfaces={() => undefined}
        onCopyFilePath={() => undefined}
        onAddBrowser={() => undefined}
        onAddBrowserInProfile={() => undefined}
        onAddTerminal={() => undefined}
        onAddPullRequest={() => undefined}
        onAddPullRequests={() => undefined}
        onAddDiff={() => undefined}
        onAddFiles={() => undefined}
        onAddDevice={() => undefined}
        {...(onAddFeatureSurface ? { onAddFeatureSurface } : {})}
        browserAvailable
        terminalAvailable
        diffAvailable
        filesAvailable
        pullRequestAvailable
        pullRequestsAvailable
        deviceAvailable
      >
        <div>content</div>
      </RightPanelTabs>,
    ),
  );
}

function renderSettings() {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  act(() => root!.render(<RightPanelSurfacesSettingsSection />));
}

function launcherKeys() {
  return document
    .querySelector("[data-surface-launcher-keys]")
    ?.getAttribute("data-surface-launcher-keys");
}

function pressKey(target: EventTarget, key: string) {
  act(() => {
    target.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
  });
}

describe("the Tasks surface in the right panel", () => {
  it("lists Planner and its four lists after core's surfaces in the launcher, and K opens Planner", () => {
    const onAddFeatureSurface = vi.fn();
    renderPanel([], onAddFeatureSurface);

    expect(launcherKeys()).toBe("BTFDMKYWUR");
    expect(document.querySelector("[data-surface-launcher-keys]")?.textContent).toContain(
      "Planner",
    );

    pressKey(document.body, "k");
    expect(onAddFeatureSurface).toHaveBeenCalledExactlyOnceWith("tasks");
  });

  it("offers Planner and its four lists last in the + menu, where K opens Planner too", async () => {
    const onAddFeatureSurface = vi.fn();
    renderPanel([previewSurface], onAddFeatureSurface);

    const trigger = document.querySelector<HTMLButtonElement>(
      'button[aria-label="Add panel surface"]',
    );
    await act(async () => {
      trigger!.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true, button: 0 }));
      trigger!.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, button: 0 }));
      trigger!.click();
    });

    const items = [...document.querySelectorAll('[role="menuitem"]')];
    expect(items.map((item) => item.textContent)).toEqual([
      "BrowserB",
      "TerminalT",
      "FilesF",
      "DiffD",
      "DeviceM",
      "PlannerK",
      "My tasksY",
      "TasksW",
      "AutomationsU",
      "My routinesR",
    ]);

    pressKey(items[0]!, "k");
    expect(onAddFeatureSurface).toHaveBeenCalledExactlyOnceWith("tasks");
  });

  it("titles the open surface's tab Planner", () => {
    renderPanel([tasksSurface], vi.fn());
    const tabBar = document.querySelector("[data-right-panel-tab-list]");
    expect(tabBar?.textContent).toContain("Planner");
    expect(document.querySelector('[aria-label="Close Planner"]')).not.toBeNull();
  });

  it("leaves the entries switched off in Settings out of the panel menu and the palette", () => {
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    function PaletteItems() {
      return (
        <ul data-palette-items="">
          {useProductPanelSurfacePaletteItems().map((item) => (
            <li key={item.value}>{item.title}</li>
          ))}
        </ul>
      );
    }
    const paletteTitles = () =>
      [...document.querySelectorAll("[data-palette-items] li")].map((item) => item.textContent);
    act(() =>
      root!.render(
        <>
          <RightPanelSurfacesSettingsSection />
          <PaletteItems />
        </>,
      ),
    );
    const panelSwitch = (label: string) =>
      document.querySelector<HTMLElement>(`[aria-label="Show ${label} in the panel menu"]`)!;
    expect(paletteTitles()).toEqual([
      "Open Planner in the panel",
      "Open My tasks in the panel",
      "Open Tasks in the panel",
      "Open Automations in the panel",
      "Open My routines in the panel",
    ]);

    act(() => panelSwitch("Planner").click());
    act(() => panelSwitch("My routines").click());
    expect(panelSwitch("Planner").getAttribute("aria-checked")).toBe("false");
    expect(paletteTitles()).toEqual([
      "Open My tasks in the panel",
      "Open Tasks in the panel",
      "Open Automations in the panel",
    ]);
    act(() => root?.unmount());
    container.remove();

    const onAddFeatureSurface = vi.fn();
    renderPanel([], onAddFeatureSurface);
    expect(launcherKeys()).toBe("BTFDMYWU");
    pressKey(document.body, "k");
    pressKey(document.body, "r");
    expect(onAddFeatureSurface).not.toHaveBeenCalled();
    act(() => root?.unmount());
    container.remove();

    // Switched back on, an entry returns.
    renderSettings();
    act(() => panelSwitch("Planner").click());
    act(() => root?.unmount());
    container.remove();
    renderPanel([], onAddFeatureSurface);
    expect(launcherKeys()).toBe("BTFDMKYWU");
  });

  it("leaves Tasks out of a build without the feature and of panels not beside a thread", () => {
    product.tasks = false;
    renderPanel([], vi.fn());
    expect(launcherKeys()).toBe("BTFDM");
    act(() => root?.unmount());
    container?.remove();

    product.tasks = true;
    renderPanel([], undefined);
    expect(launcherKeys()).toBe("BTFDM");
  });
});

describe("the Planner's row in the sidebar", () => {
  // The page is lazy: its modules load here, not within the test's wait.
  beforeAll(async () => {
    const { WEB_PRODUCT } = await import("./productEntry");
    await WEB_PRODUCT.routes.find((route) => route.path === "/planner")!.load();
  }, 60_000);

  async function renderPlannerPage() {
    const router = createRouter({
      routeTree: createRootRoute({
        component: () => (
          <SidebarProvider>
            <ProductSidebarNavigation />
            <SidebarPlannerSettingsSection />
            <ProductRoutePage pathname="/planner" />
          </SidebarProvider>
        ),
      }),
      history: createMemoryHistory({ initialEntries: ["/planner"] }),
    });
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    await act(async () => root!.render(<RouterProvider router={router} />));
  }
  const rows = () =>
    [...document.querySelectorAll('[data-track^="nav."]')].map((row) =>
      row.getAttribute("data-track"),
    );
  const button = (label: string) => document.querySelector<HTMLElement>(`[aria-label="${label}"]`)!;

  it("is off until Settings turns it on, keeps the choice, and never closes the page", async () => {
    await renderPlannerPage();
    expect(rows()).toEqual(["nav.tasks"]);
    await vi.waitFor(() => expect(container?.textContent).toContain("Life OS task"), {
      timeout: 5000,
    });

    act(() => button("Show Planner in the sidebar").click());
    expect(rows()).toEqual(["nav.planner", "nav.tasks"]);

    // A reload.
    act(() => root?.unmount());
    container?.remove();
    await renderPlannerPage();
    expect(rows()).toEqual(["nav.planner", "nav.tasks"]);

    act(() => button("Reset Planner in the sidebar to default").click());
    expect(rows()).toEqual(["nav.tasks"]);
  });
});

describe("the Tasks surface's content", () => {
  // The panel loads lazily, and its module graph alone can outlast a test's
  // wait on a busy CI runner. Load it once up front so each test waits only
  // on its own render.
  beforeAll(async () => {
    const { WEB_PRODUCT } = await import("./productEntry");
    await Promise.all(WEB_PRODUCT.rightPanelSurfaces.map((surface) => surface.load()));
  }, 60_000);

  // The thread beside the panel is in Life OS; the page's filters decide what is listed.
  function renderTasks(storage: Record<string, unknown>, featureSurfaceId = "tasks") {
    for (const [key, value] of Object.entries(storage)) {
      window.localStorage.setItem(key, JSON.stringify(value));
    }
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    act(() =>
      root!.render(
        <SidebarProvider>
          <ProductRightPanelSurface
            featureSurfaceId={featureSurfaceId}
            environmentId={"local" as never}
            threadId={"thread" as never}
            projectId={"life-os" as never}
          />
        </SidebarProvider>,
      ),
    );
  }
  const shows = (text: string) => document.body.textContent?.includes(text) === true;
  const floatingControl = (selector: string) =>
    document.querySelector(`[data-tasks-floating-actions] ${selector}`);

  it("lists the planner's routines in every project, not only the thread's", async () => {
    renderTasks({ "tasks.planner.kind": "routine" });

    await vi.waitFor(() => expect(shows("Health routine")).toBe(true), { timeout: 5000 });
    expect(shows("Life OS routine")).toBe(true);
    expect(tasksServer.pageInputs.filter((input) => input.projectId !== undefined)).toEqual([]);
  });

  it("puts the list beside the week when the planner is wide, and stacks them when narrow", async () => {
    const listBesideWeek = () => document.querySelector('[aria-label="Resize the task list"]');
    const stacked = () => document.querySelector('[aria-label="Resize the week"]');
    // The planner's first measurement, before any resize.
    const measure = vi
      .spyOn(window.HTMLElement.prototype, "getBoundingClientRect")
      .mockReturnValue({ width: 1250 } as DOMRect);
    try {
      renderTasks({});
      await vi.waitFor(() => expect(listBesideWeek()).not.toBeNull(), { timeout: 5000 });
      expect(stacked()).toBeNull();

      act(() => dom.resize(400));
      expect(stacked()).not.toBeNull();
      expect(listBesideWeek()).toBeNull();

      act(() => dom.resize(900));
      expect(listBesideWeek()).not.toBeNull();
      act(() => root?.unmount());
      container?.remove();

      measure.mockReturnValue({ width: 400 } as DOMRect);
      renderTasks({});
      await vi.waitFor(() => expect(stacked()).not.toBeNull(), { timeout: 5000 });
      expect(listBesideWeek()).toBeNull();
    } finally {
      measure.mockRestore();
    }
  });

  it("shows the planner in the Planner tab, even where the old Tasks tab last showed the table", async () => {
    const kindSwitch = () => document.querySelector('[aria-label="Tasks or routines"]');
    renderTasks({ "tasks.view": "table", "tasks.planner.kind": "task" });

    await vi.waitFor(() => expect(shows("Life OS task")).toBe(true), { timeout: 5000 });
    expect(kindSwitch()).not.toBeNull();
    expect(document.querySelector("[data-task-filters-button]")).toBeNull();
  });

  it("opens each entry on its own view, whatever the Planner tab last showed, with no switches", async () => {
    const floating = () => document.querySelector("[data-tasks-floating-actions]");
    const switches = () => document.querySelector('[aria-label="Tasks or routines"]');
    // The Planner tab's last choice: routines.
    const plannerTab = { "tasks.planner.kind": "routine" };
    const remount = () => {
      act(() => root?.unmount());
      container?.remove();
    };

    renderTasks(plannerTab, "tasks.mine");
    await vi.waitFor(() => expect(shows("Life OS task")).toBe(true), { timeout: 5000 });
    expect(shows("Health routine")).toBe(false);
    expect(floatingControl('[aria-label="New task"]')).not.toBeNull();
    expect(switches()).toBeNull();
    remount();

    renderTasks({ "tasks.planner.kind": "task" }, "tasks.routines");
    await vi.waitFor(() => expect(shows("Life OS routine")).toBe(true), { timeout: 5000 });
    expect(shows("Life OS task")).toBe(false);
    expect(floatingControl('[aria-label="New routine"]')).not.toBeNull();
    expect(switches()).toBeNull();
    remount();

    renderTasks({}, "tasks.workers");
    await vi.waitFor(() => expect(shows("Health task")).toBe(true), { timeout: 5000 });
    expect(floatingControl("[data-task-filters-button]")).not.toBeNull();
    expect(switches()).toBeNull();
    remount();

    renderTasks({}, "tasks.automations");
    await vi.waitFor(() => expect(floating()).not.toBeNull(), { timeout: 5000 });
    expect(floatingControl('[aria-label="New automation"]')).not.toBeNull();
    expect(switches()).toBeNull();
  });

  it("floats the environment choice in My tasks while its environment has no planner", async () => {
    tasksServer.second.on = true;
    renderTasks({ "tasks.planner.environment": tasksServer.second.environmentId }, "tasks.mine");

    await vi.waitFor(() => expect(shows("older server without the planner")).toBe(true), {
      timeout: 5000,
    });
    expect(floatingControl('[aria-label="Environment"]')).not.toBeNull();
  });

  it("keeps the Tasks entry's filters apart from the Tasks page's", async () => {
    renderTasks({ "upcomputer:pages:project": "health" }, "tasks.workers");
    await vi.waitFor(() => expect(shows("Health task")).toBe(true), { timeout: 5000 });
    expect(shows("Life OS task")).toBe(true);
    act(() => root?.unmount());
    container?.remove();

    renderTasks({ "upcomputer:pages:project:panel.workers": "health" }, "tasks.workers");
    await vi.waitFor(() => expect(shows("Health task")).toBe(true), { timeout: 5000 });
    expect(shows("Life OS task")).toBe(false);
  });
});
