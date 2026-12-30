import * as NodeAssert from "node:assert/strict";
import { createElement, act } from "react";
import { afterEach, test, vi } from "vite-plus/test";

import {
  ALL_CHOICE,
  type FilterChoice,
  NO_CHOICE,
  onlyChoice,
  toggledChoice,
} from "@t3tools/tasks-client/filterChoice";
import { TASK_TAG_NONE } from "@t3tools/tasks-contracts/v1";

function memoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    clear: () => store.clear(),
    getItem: (key) => store.get(key) ?? null,
    key: (index) => [...store.keys()][index] ?? null,
    get length() {
      return store.size;
    },
    removeItem: (key) => {
      store.delete(key);
    },
    setItem: (key, value) => {
      store.set(key, value);
    },
  };
}

afterEach(() => {
  vi.resetModules();
  vi.unstubAllGlobals();
});

test("the project choice is shared by the pages, and all filters survive a remount", async () => {
  const storage = memoryStorage();
  vi.stubGlobal("window", Object.assign(new EventTarget(), { localStorage: storage }));
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const { create } = await import("react-test-renderer");
  const filters = await import("./pageFilters.ts");

  const seen: Record<string, unknown> = {};
  let setProject: (choice: FilterChoice) => void = () => undefined;
  let setTaskFilters: (value: typeof filters.DEFAULT_TASKS_PAGE_FILTERS) => void = () => undefined;
  function TasksPage() {
    const [project, set] = filters.usePagesProjectChoice();
    const [taskFilters, setFilters] = filters.useTasksPageFilters();
    setProject = set;
    setTaskFilters = setFilters;
    seen.tasksProject = project;
    seen.taskFilters = taskFilters;
    return null;
  }
  function AgentsPage() {
    seen.agentsProject = filters.usePagesProjectChoice()[0];
    return null;
  }
  function AutomationsPage() {
    seen.automationsProject = filters.usePagesProjectChoice()[0];
    return null;
  }

  let pages!: ReturnType<typeof create>;
  await act(async () => {
    pages = create(
      createElement("div", null, [
        createElement(TasksPage, { key: "tasks" }),
        createElement(AgentsPage, { key: "agents" }),
        createElement(AutomationsPage, { key: "automations" }),
      ]),
    );
  });
  NodeAssert.deepEqual(seen.tasksProject, ALL_CHOICE, "All projects by default");
  NodeAssert.deepEqual(seen.taskFilters, filters.DEFAULT_TASKS_PAGE_FILTERS);

  const chosen = {
    status: { mode: "except", values: ["Done", "Cancelled"] },
    lastRun: onlyChoice(["failed"]),
    tags: onlyChoice(["browser-use", "ui"]),
  } as const;
  const project = onlyChoice(["repo:upcomputer"]);
  await act(async () => {
    setProject(project);
    setTaskFilters(chosen);
  });
  NodeAssert.deepEqual(seen.agentsProject, project, "Agents follow the choice on Tasks");
  NodeAssert.deepEqual(seen.automationsProject, project);
  await act(async () => pages.unmount());

  for (const key of Object.keys(seen)) delete seen[key];
  await act(async () => {
    pages = create(createElement(TasksPage));
  });
  NodeAssert.deepEqual(seen.tasksProject, project, "the project survives a remount");
  NodeAssert.deepEqual(seen.taskFilters, chosen, "the Tasks filters survive a remount");
  NodeAssert.deepEqual(
    [...Array(storage.length).keys()].map((index) => storage.key(index)).toSorted(),
    [filters.PAGES_PROJECT_STORAGE_KEY, filters.TASKS_PAGE_FILTERS_STORAGE_KEY],
    "stored under the pages' own keys, apart from the sidebar's state",
  );

  await act(async () => setProject(ALL_CHOICE));
  NodeAssert.deepEqual(seen.tasksProject, ALL_CHOICE, "All projects clears the choice");
  await act(async () => pages.unmount());
});

test("filters saved with one value each still load, showing active tasks", async () => {
  const storage = memoryStorage();
  storage.setItem(
    "upcomputer:tasks:filters",
    JSON.stringify({ status: "To Do", lastRun: "__all__", tags: ["ui"] }),
  );
  storage.setItem("upcomputer:pages:project", JSON.stringify("repo:upcomputer"));
  vi.stubGlobal("window", Object.assign(new EventTarget(), { localStorage: storage }));
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const { create } = await import("react-test-renderer");
  const filters = await import("./pageFilters.ts");
  let seen: unknown;
  let project: unknown;
  function TasksPage() {
    seen = filters.useTasksPageFilters()[0];
    project = filters.usePagesProjectChoice()[0];
    return null;
  }
  let page!: ReturnType<typeof create>;
  await act(async () => {
    page = create(createElement(TasksPage));
  });
  NodeAssert.deepEqual(
    seen,
    { status: onlyChoice(["To Do"]), lastRun: ALL_CHOICE, tags: onlyChoice(["ui"]) },
    "the same picks; no archive choice reads as active",
  );
  NodeAssert.deepEqual(project, onlyChoice(["repo:upcomputer"]));
  await act(async () => page.unmount());
});

test("trigger tags come from enabled, unarchived agents only", async () => {
  const { agentTriggerTags } = await import("./tagSuggestions.ts");
  NodeAssert.deepEqual(
    [
      ...agentTriggerTags([
        { enabled: true, startTags: ["browser-use", "dev-2"] },
        { enabled: false, startTags: ["paused"] },
        { enabled: true, archivedAt: "2026-10-19T09:00:00.000Z", startTags: ["archived"] },
      ]),
    ],
    ["browser-use", "dev-2"],
  );
});

test("the filter button counts each filter that is off its default", async () => {
  const { appliedTaskFilterCount, DEFAULT_TASKS_PAGE_FILTERS } = await import("./pageFilters.ts");
  NodeAssert.equal(appliedTaskFilterCount(DEFAULT_TASKS_PAGE_FILTERS, false), 0);
  NodeAssert.equal(
    appliedTaskFilterCount({ status: ALL_CHOICE, lastRun: ALL_CHOICE, tags: ALL_CHOICE }, false),
    0,
    "no archive choice reads as Active",
  );
  NodeAssert.equal(
    appliedTaskFilterCount(
      {
        ...DEFAULT_TASKS_PAGE_FILTERS,
        status: { mode: "except", values: ["Done", "Cancelled"] },
        tags: onlyChoice(["ui"]),
      },
      false,
    ),
    2,
  );
  NodeAssert.equal(
    appliedTaskFilterCount(
      {
        status: onlyChoice(["Done"]),
        lastRun: onlyChoice(["failed"]),
        tags: onlyChoice(["ui", "dev-2"]),
        archive: "all",
      },
      true,
    ),
    5,
    "several tags count once, and so does the project",
  );
});

test("a task passes with any picked tag, and hiding tags hides exactly those tasks", async () => {
  const { DEFAULT_TASKS_PAGE_FILTERS, matchesTaskFilters } = await import("./pageFilters.ts");
  const task = (tags: string[], status = "To Do") => ({ status, tags, runCounts: [] });
  const tasks = [
    task(["ui"]),
    task(["ui", "bug"]),
    task(["sync"]),
    task([]),
    task(["bug"], "done"),
    // A status nobody had when the filter was saved.
    task([], "Needs review"),
  ];
  const passing = (filters: Partial<typeof DEFAULT_TASKS_PAGE_FILTERS>) =>
    tasks.flatMap((candidate, index) =>
      matchesTaskFilters(candidate, { ...DEFAULT_TASKS_PAGE_FILTERS, ...filters }) ? [index] : [],
    );
  const picked = onlyChoice(["ui", "bug"]);
  NodeAssert.deepEqual(passing({}), [0, 1, 2, 3, 4, 5]);
  NodeAssert.deepEqual(passing({ tags: picked }), [0, 1, 4]);
  NodeAssert.deepEqual(
    passing({ tags: { mode: "except", values: picked.values } }),
    [2, 3, 5],
    "untagged tasks too",
  );
  NodeAssert.deepEqual(passing({ tags: NO_CHOICE }), [], "no tag on shows nothing");
  NodeAssert.deepEqual(
    passing({ status: { mode: "except", values: ["Done"] } }),
    [0, 1, 2, 3, 5],
    "statuses compare whatever their case, and a new one shows",
  );
  NodeAssert.deepEqual(
    passing({ lastRun: onlyChoice(["failed", "__none__"]) }),
    [0, 1, 2, 3, 4, 5],
  );
});

test("an option switches alone, and every one on or off is All or nothing", () => {
  const options = ["To Do", "Done", "Cancelled"];
  const pick = (choice: FilterChoice, value: string) => toggledChoice(choice, value, options);
  const rest = pick(pick(ALL_CHOICE, "Done"), "Cancelled");
  NodeAssert.deepEqual(rest, { mode: "except", values: ["Done", "Cancelled"] });
  NodeAssert.deepEqual(pick(pick(rest, "Done"), "Cancelled"), ALL_CHOICE);
  NodeAssert.deepEqual(pick(rest, "To Do"), NO_CHOICE, "the last one off is nothing");
  const two = pick(pick(NO_CHOICE, "Done"), "Cancelled");
  NodeAssert.deepEqual(two, onlyChoice(["Done", "Cancelled"]));
  NodeAssert.deepEqual(pick(two, "To Do"), ALL_CHOICE, "every one on is All");
});

test("the same tags on give the same tasks, however they were picked", async () => {
  const { DEFAULT_TASKS_PAGE_FILTERS, matchesTaskFilters } = await import("./pageFilters.ts");
  const options = ["docs", "notes", "web", TASK_TAG_NONE];
  const pick = (choice: FilterChoice, ...values: string[]) =>
    values.reduce((next, value) => toggledChoice(next, value, options), choice);
  const tasks = [["docs", "web"], ["notes"], ["web"], []];
  const passing = (tags: FilterChoice) =>
    tasks.filter((taskTags) =>
      matchesTaskFilters(
        { status: "To Do", tags: taskTags, runCounts: [] },
        { ...DEFAULT_TASKS_PAGE_FILTERS, tags },
      ),
    );
  const picked = pick(NO_CHOICE, "docs", "notes");
  const left = pick(ALL_CHOICE, "web", TASK_TAG_NONE);
  NodeAssert.deepEqual(passing(picked), [["docs", "web"], ["notes"]]);
  NodeAssert.deepEqual(passing(left), passing(picked));
  NodeAssert.deepEqual(passing(pick(ALL_CHOICE, "web")), [["docs", "web"], ["notes"], []]);
});
