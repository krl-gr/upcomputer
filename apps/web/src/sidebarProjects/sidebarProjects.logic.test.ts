import { describe, expect, it } from "vite-plus/test";

import {
  ALL_PROJECTS_ROW_KEY as ALL,
  buildSidebarProjectsRows,
  manualAllProjectsIndex,
  sidebarProjectsDragOrder,
} from "./sidebarProjects.logic";

interface TestProject {
  readonly projectKey: string;
  readonly scratch?: boolean;
  readonly primary?: boolean;
  readonly pinned?: boolean;
}

const project = (projectKey: string, extra: Partial<TestProject> = {}): TestProject => ({
  projectKey,
  primary: true,
  ...extra,
});

const PROJECTS = [
  project("a"),
  project("scratch", { scratch: true }),
  project("b"),
  project("c"),
  project("d"),
];

function rows(
  projects: TestProject[],
  options: {
    readonly allProjectsIndex?: number;
    readonly selectedKey?: string;
    readonly heldOrder?: ReadonlyArray<string>;
  } = {},
) {
  const result = buildSidebarProjectsRows({
    projects,
    allProjectsIndex: options.allProjectsIndex ?? 0,
    selectedKey: options.selectedKey ?? ALL,
    isScratch: (entry) => entry.scratch === true,
    isPrimary: (entry) => entry.primary === true,
    isPinned: (entry) => entry.pinned === true,
    heldOrder: options.heldOrder ?? null,
  });
  const label = (row: (typeof result.preview)[number]) =>
    row.kind === "all" ? "All" : row.kind === "scratch" ? `No project (${row.key})` : row.key;
  return { preview: result.preview.map(label), overflow: result.overflow.map(label) };
}

describe("buildSidebarProjectsRows", () => {
  it("sorts All projects and No project with the projects and shows three rows before More", () => {
    expect(rows(PROJECTS)).toEqual({
      preview: ["All", "a", "No project (scratch)"],
      overflow: ["b", "c", "d"],
    });
    // All projects and No project go to More when the projects have newer activity.
    expect(
      rows([project("a"), project("b"), project("c"), project("scratch", { scratch: true })], {
        allProjectsIndex: 4,
        selectedKey: "a",
      }),
    ).toEqual({ preview: ["a", "b", "c"], overflow: ["No project (scratch)", "All"] });
  });

  it("keeps a selected row from More visible in the last preview slot", () => {
    expect(rows(PROJECTS, { selectedKey: "d" })).toEqual({
      preview: ["All", "a", "d"],
      overflow: ["No project (scratch)", "b", "c"],
    });
    const projects = [project("a"), project("b"), project("c"), project("s", { scratch: true })];
    expect(rows(projects, { allProjectsIndex: 4 })).toEqual({
      preview: ["a", "b", "All"],
      overflow: ["c", "No project (s)"],
    });
    expect(rows(projects, { allProjectsIndex: 4, selectedKey: "s" })).toEqual({
      preview: ["a", "b", "No project (s)"],
      overflow: ["c", "All"],
    });
  });

  it("keeps the held order on screen, with new rows in their own slots", () => {
    // All projects was just dragged first in the manual order, but the pointer is still in the sidebar.
    expect(
      rows([project("a"), project("b"), project("c"), project("new")], {
        allProjectsIndex: 0,
        heldOrder: ["a", "b", ALL, "c"],
      }),
    ).toEqual({ preview: ["a", "b", "All"], overflow: ["c", "new"] });
    expect(
      rows([project("new"), project("a"), project("b")], { heldOrder: ["b", ALL, "a"] }),
    ).toEqual({ preview: ["b", "new", "All"], overflow: ["a"] });
  });

  it("shows pinned projects before More, after a leading All projects, growing the preview", () => {
    const pin = (key: string) => project(key, { pinned: true });
    expect(rows([...PROJECTS.slice(0, 4), pin("d")])).toEqual({
      preview: ["All", "d", "a"],
      overflow: ["No project (scratch)", "b", "c"],
    });
    expect(rows([project("a"), pin("b"), pin("c"), pin("d")])).toEqual({
      preview: ["All", "b", "c", "d"],
      overflow: ["a"],
    });
    // All projects placed after a project in the manual order stays among the unpinned rows.
    expect(rows([project("a"), project("b"), pin("c")], { allProjectsIndex: 1 })).toEqual({
      preview: ["c", "a", "All"],
      overflow: ["b"],
    });
    // A selected row from More takes the last unpinned slot, or a new one after the pins.
    expect(rows([project("a"), project("b"), pin("c")], { selectedKey: "b" })).toEqual({
      preview: ["All", "c", "b"],
      overflow: ["a"],
    });
    expect(rows([project("a"), pin("b"), pin("c")], { selectedKey: "a" })).toEqual({
      preview: ["All", "b", "c", "a"],
      overflow: [],
    });
    // A row pinned under the pointer keeps its slot until the pointer leaves.
    expect(
      rows([project("a"), pin("b"), project("c")], { heldOrder: [ALL, "a", "b", "c"] }),
    ).toEqual({ preview: ["All", "a", "b"], overflow: ["c"] });
  });

  it("has no rows without projects and no More without overflow", () => {
    expect(rows([])).toEqual({ preview: [], overflow: [] });
    expect(rows([project("a")], { selectedKey: "a", allProjectsIndex: 1 })).toEqual({
      preview: ["a", "All"],
      overflow: [],
    });
  });

  it("uses the primary environment's Scratch project and lists any other one as a project", () => {
    expect(
      rows([
        project("remote-scratch", { scratch: true, primary: false }),
        project("local-scratch", { scratch: true }),
        project("a"),
      ]),
    ).toEqual({
      preview: ["All", "remote-scratch", "No project (local-scratch)"],
      overflow: ["a"],
    });
  });
});

describe("All projects' place", () => {
  it("follows its entry in the manual order, and comes first without one", () => {
    const projectOrderKeys = [["a"], ["b-local", "b-remote"], ["c"], ["unlisted"]];
    expect(manualAllProjectsIndex({ projectOrder: ["a", "b-local", "c"], projectOrderKeys })).toBe(
      0,
    );
    expect(
      manualAllProjectsIndex({ projectOrder: ["a", "b-remote", ALL, "c"], projectOrderKeys }),
    ).toBe(2);
    expect(
      manualAllProjectsIndex({ projectOrder: ["a", "b-local", "c", ALL], projectOrderKeys }),
    ).toBe(3);
  });

  it("reorders from the rows as shown, keeping other computers' projects", () => {
    expect(
      sidebarProjectsDragOrder({
        rowOrderKeys: [["b"], [ALL], ["a-local", "a-remote"]],
        projectOrder: ["elsewhere", "a-local", "b"],
      }),
    ).toEqual(["b", ALL, "a-local", "a-remote", "elsewhere"]);
  });
});
