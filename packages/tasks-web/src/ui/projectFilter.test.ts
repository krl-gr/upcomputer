import * as NodeAssert from "node:assert/strict";
import { test } from "vite-plus/test";
import type { EnvironmentId, ProjectId } from "@t3tools/contracts/baseSchemas";

import { planStatusGroupLanes } from "@t3tools/tasks-client/state/taskLanes";
import type { TasksStateTarget } from "@t3tools/tasks-client/state/tasksState";
import {
  filterByProjectFilter,
  planTaskQueryLanes,
  preferredProject,
  showsNoTasks,
  type ViewProjectFilter,
} from "./projectFilter.ts";
import {
  ALL_CHOICE,
  type FilterChoice,
  NO_CHOICE,
  onlyChoice,
} from "@t3tools/tasks-client/filterChoice";
import { DEFAULT_TASKS_PAGE_FILTERS } from "./pageFilters.ts";

const env = (id: string) => id as EnvironmentId;
const project = (id: string) => id as ProjectId;
const ref = (environmentId: string, projectId: string) => ({
  environmentId: env(environmentId),
  projectId: project(projectId),
});

// One logical repo checked out twice on the laptop and once on a remote box.
const repoFilter: ViewProjectFilter = {
  key: "repo:upcomputer",
  projectRefs: [ref("laptop", "p-main"), ref("laptop", "p-worktree"), ref("remote", "p-remote")],
};

const target = (environmentId: string, projectIds: string[]) =>
  ({
    environmentId: env(environmentId),
    projectNameById: new Map(projectIds.map((id) => [project(id), id])),
  }) as unknown as TasksStateTarget;

test("agents keep member-project and global agents; automations keep member projects only", () => {
  const items = [
    { name: "main", environmentId: env("laptop"), projectId: project("p-main") },
    { name: "remote", environmentId: env("remote"), projectId: project("p-remote") },
    { name: "other", environmentId: env("laptop"), projectId: project("p-other") },
    // Same project id in another environment is a different project.
    { name: "wrong-env", environmentId: env("remote"), projectId: project("p-main") },
    { name: "global", environmentId: env("laptop"), projectId: null },
  ];
  const names = (list: ReadonlyArray<{ name: string }>) => list.map(({ name }) => name);

  NodeAssert.deepEqual(names(filterByProjectFilter(items, repoFilter, { includeGlobal: true })), [
    "main",
    "remote",
    "global",
  ]);
  NodeAssert.deepEqual(names(filterByProjectFilter(items, repoFilter)), ["main", "remote"]);
  NodeAssert.deepEqual(
    names(filterByProjectFilter(items, { ...repoFilter, except: true })),
    ["other", "wrong-env"],
    "hidden projects stay hidden, and any other shows, also one added later",
  );
  NodeAssert.equal(filterByProjectFilter(items, null), items, "All projects keeps the same array");
});

test("create forms preselect the first available project the filter shows", () => {
  const projects = [
    { environmentId: env("laptop"), id: project("p-other") },
    { environmentId: env("remote"), id: project("p-remote") },
    { environmentId: env("laptop"), id: project("p-worktree") },
  ];
  // p-main is not mutable/available, so the next member in order wins.
  NodeAssert.equal(preferredProject(projects, repoFilter), projects[2]);
  NodeAssert.equal(preferredProject(projects, null), projects[0]);
  const missing = { key: "missing", projectRefs: [ref("laptop", "missing")] };
  NodeAssert.equal(preferredProject(projects, missing), projects[0]);
  NodeAssert.equal(preferredProject([], repoFilter), undefined);

  const hidden = (...projectRefs: ViewProjectFilter["projectRefs"][number][]) => ({
    key: "hidden",
    projectRefs,
    except: true,
  });
  NodeAssert.equal(preferredProject(projects, hidden(ref("laptop", "p-other"))), projects[1]);
  NodeAssert.equal(
    preferredProject(projects, hidden(...projects.map((p) => ref(p.environmentId, p.id)))),
    projects[0],
    "every available one hidden falls back to the first",
  );
});

test("task queries run one lane per member project, scoped to its environment, agent tasks only", () => {
  const targets = [
    target("laptop", ["p-main", "p-worktree", "p-other"]),
    target("remote", ["p-remote"]),
    target("ci", ["p-ci"]),
  ];
  const lanes = (projectFilter: ViewProjectFilter | null, status: FilterChoice = ALL_CHOICE) =>
    planTaskQueryLanes({
      targets,
      projectFilter,
      filters: { ...DEFAULT_TASKS_PAGE_FILTERS, status },
      pageSize: 100,
    }).map((lane) => [lane.target.environmentId, lane.search]);

  NodeAssert.deepEqual(lanes(repoFilter, onlyChoice(["Backlog"])), [
    ["laptop", { projectId: "p-main", audience: "agent", status: "Backlog", limit: 100 }],
    ["laptop", { projectId: "p-worktree", audience: "agent", status: "Backlog", limit: 100 }],
    ["remote", { projectId: "p-remote", audience: "agent", status: "Backlog", limit: 100 }],
  ]);
  NodeAssert.deepEqual(lanes(null), [
    ["laptop", { audience: "agent", limit: 100 }],
    ["remote", { audience: "agent", limit: 100 }],
    ["ci", { audience: "agent", limit: 100 }],
  ]);
  const except = (...values: string[]) => ({ mode: "except", values });
  NodeAssert.deepEqual(
    lanes({ ...repoFilter, except: true }, { mode: "except", values: ["Done"] }),
    [
      ["laptop", { projectChoice: except("p-main", "p-worktree"), excludeStatuses: ["Done"] }],
      ["remote", { projectChoice: except("p-remote"), excludeStatuses: ["Done"] }],
      ["ci", { excludeStatuses: ["Done"] }],
    ].map(([id, search]) => [id, { audience: "agent", ...(search as object), limit: 100 }]),
    "hidden projects leave each environment one lane without its own of them",
  );
  NodeAssert.deepEqual(
    lanes(null, onlyChoice(["To Do", "Blocked"]))
      .slice(0, 2)
      .map(([, search]) => search),
    [
      { audience: "agent", status: "To Do", limit: 100 },
      { audience: "agent", status: "Blocked", limit: 100 },
    ],
  );

  const noProject: ViewProjectFilter = { key: "none", projectRefs: [] };
  NodeAssert.deepEqual(
    lanes(noProject, NO_CHOICE),
    lanes(null),
    "with nothing on, the queries stay, so the options do too and the next pick has rows",
  );
  NodeAssert.equal(showsNoTasks(noProject, DEFAULT_TASKS_PAGE_FILTERS), true);
  NodeAssert.equal(showsNoTasks(null, { ...DEFAULT_TASKS_PAGE_FILTERS, tags: NO_CHOICE }), true);
  NodeAssert.equal(showsNoTasks(repoFilter, DEFAULT_TASKS_PAGE_FILTERS), false);

  const keys = planTaskQueryLanes({
    targets,
    projectFilter: repoFilter,
    filters: DEFAULT_TASKS_PAGE_FILTERS,
    pageSize: 100,
  }).map((lane) => lane.key);
  NodeAssert.equal(new Set(keys).size, keys.length, "lane keys are unique per project");

  // Active is the server's default, so only the other archive modes are sent.
  const archive = (mode: "active" | "archived" | "all") =>
    planTaskQueryLanes({
      targets: [target("laptop", ["p-main"])],
      projectFilter: null,
      filters: { ...DEFAULT_TASKS_PAGE_FILTERS, archive: mode },
      pageSize: 100,
    }).map((lane) => lane.search);
  NodeAssert.deepEqual(archive("active"), [{ audience: "agent", limit: 100 }]);
  NodeAssert.deepEqual(archive("archived"), [
    { audience: "agent", archive: "archived", limit: 100 },
  ]);
  NodeAssert.deepEqual(archive("all"), [{ audience: "agent", archive: "all", limit: 100 }]);
});

test("tags and last runs go to the server, a lone pick as older servers take it", () => {
  const search = (filters: Partial<typeof DEFAULT_TASKS_PAGE_FILTERS>) => {
    const [lane] = planTaskQueryLanes({
      targets: [target("laptop", ["p-main"])],
      projectFilter: null,
      filters: { ...DEFAULT_TASKS_PAGE_FILTERS, ...filters },
      pageSize: 100,
    });
    const { audience: _, limit: __, ...rest } = lane!.search;
    return rest;
  };
  NodeAssert.deepEqual(search({}), {});
  // The server's `tags` requires every tag (AND), so several go as a choice.
  NodeAssert.deepEqual(search({ tags: onlyChoice(["ui"]) }), { tags: ["ui"] });
  for (const tags of [
    onlyChoice(["browser-use", "ui"]),
    { mode: "except", values: ["ui"] },
  ] as const)
    NodeAssert.deepEqual(search({ tags }), { tagChoice: tags });
  NodeAssert.deepEqual(search({ lastRun: onlyChoice(["failed"]) }), { lastRun: "failed" });
  NodeAssert.deepEqual(search({ lastRun: onlyChoice(["__none__"]) }), { lastRun: "none" });
  NodeAssert.deepEqual(search({ lastRun: { mode: "except", values: ["__none__", "failed"] } }), {
    lastRunChoice: { mode: "except", values: ["none", "failed"] },
  });
});

test("a grouped list pages each open group with tasks by itself, and a collapsed one not at all", () => {
  const lanes = planTaskQueryLanes({
    targets: [target("laptop", ["p-main"]), target("remote", ["p-remote"])],
    projectFilter: null,
    filters: DEFAULT_TASKS_PAGE_FILTERS,
    pageSize: 100,
  });
  const [laptop, remote] = lanes;
  const plan = (
    counts: Parameters<typeof planStatusGroupLanes>[0]["counts"],
    statusFilter: string | null = null,
  ) =>
    planStatusGroupLanes({
      lanes,
      counts,
      // Done is collapsed.
      open: (key) => key !== "done",
      statusFilter,
    }).map((lane) => [lane.target.environmentId, lane.search.status ?? null, lane.group ?? null]);

  NodeAssert.deepEqual(
    plan({
      [laptop!.key]: [
        { status: "Done", count: 300 },
        { status: "To Do", count: 4 },
        { status: "to do", count: 1 },
        // SQLite's NOCASE folds only ASCII, so these need a lane each.
        { status: "Готово", count: 2 },
        { status: "готово", count: 1 },
      ],
      // The remote's counts are still loading: no lanes yet.
    }),
    [
      // The server's status filter ignores case: one lane returns both spellings.
      ["laptop", "To Do", "to do"],
      ["laptop", "Готово", "готово"],
      ["laptop", "готово", "готово"],
    ],
  );
  NodeAssert.deepEqual(
    plan(
      {
        [laptop!.key]: [
          { status: "To Do", count: 4 },
          { status: "Backlog", count: 2 },
        ],
      },
      "Backlog",
    ),
    [["laptop", "Backlog", "backlog"]],
    "the status filter leaves its group",
  );
  // A server without counts lists every status in one lane, as an ungrouped list does.
  NodeAssert.deepEqual(plan({ [laptop!.key]: [], [remote!.key]: null }), [["remote", null, null]]);
  NodeAssert.deepEqual(plan({ [remote!.key]: null }, "Backlog"), [["remote", "Backlog", null]]);
});
