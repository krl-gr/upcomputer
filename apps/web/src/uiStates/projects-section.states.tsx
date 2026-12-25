import type { EnvironmentProject } from "@t3tools/client-runtime/state/shell";
import { selectProjectGroupingSettings } from "@t3tools/client-runtime/state/project-grouping";
import { EnvironmentId, ProjectId } from "@t3tools/contracts/baseSchemas";
import { DEFAULT_CLIENT_SETTINGS } from "@t3tools/contracts/settings";
import { it, vi } from "vite-plus/test";

import { SidebarProvider } from "../components/ui/sidebar";
import { __setClientSettingsForTests } from "../hooks/useSettings";
import { buildSidebarProjectSnapshots } from "../sidebarProjectGrouping";
import { SidebarProjectsSection } from "../sidebarProjects/SidebarProjectsSection";
import { ALL_PROJECTS_ROW_KEY } from "../sidebarProjects/sidebarProjects.logic";
import { useUiStateStore } from "../uiStateStore";
import { captureUiStateSheet, type UiState } from "./uiStateSheet";

const ENVIRONMENT_ID = EnvironmentId.make("environment-ui-states");
const SCRATCH_ROOT = "/Users/me/.upcomputer/scratch";
const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.now();
const daysAgo = (days: number) => new Date(NOW - days * DAY).toISOString();

// Data sources, not UI: the server config that marks the Scratch project, and no threads,
// so each project sorts by its own timestamp.
vi.mock("../state/entities", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useServerConfigs: () =>
    new Map([["environment-ui-states", { scratchWorkspaceRoot: "/Users/me/.upcomputer/scratch" }]]),
  useQuietThreadShells: () => [],
  useDelegatedUnderParent: () => new Set(),
}));
// Permissions and the server write, not UI: every project here can be pinned.
vi.mock("../hooks/useProjectGroupUpdate", () => ({
  useProjectPin: () => ({ canPinProjectGroup: () => true, setProjectGroupPinned: () => undefined }),
}));
vi.mock("../state/environments", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  usePrimaryEnvironmentId: () => "environment-ui-states",
}));

function project(
  id: string,
  title: string,
  updatedDaysAgo: number,
  icon: EnvironmentProject["projectIcon"],
  workspaceRoot = `/Users/me/code/${id}`,
): EnvironmentProject {
  return {
    id: ProjectId.make(id),
    environmentId: ENVIRONMENT_ID,
    title,
    workspaceRoot,
    repositoryIdentity: null,
    defaultModelSelection: null,
    projectIcon: icon,
    scripts: [],
    createdAt: daysAgo(60),
    updatedAt: daysAgo(updatedDaysAgo),
  };
}

// In the sidebar's "updated_at" order, as useSidebarProjectGroups sorts them.
const PROJECTS = [
  project("upcomputer", "UpComputer", 1, { kind: "monogram", text: "UC", color: "blue" }),
  project("site", "Marketing site", 2, { kind: "monogram", text: "MS", color: "green" }),
  project("scratch", "Scratch", 3, null, SCRATCH_ROOT),
  project("docs", "Docs", 4, { kind: "monogram", text: "D", color: "orange" }),
  project("infra", "Infra", 5, { kind: "monogram", text: "IN", color: "purple" }),
];
const GROUPS = buildSidebarProjectSnapshots({
  projects: PROJECTS,
  settings: selectProjectGroupingSettings(DEFAULT_CLIENT_SETTINGS),
  groupScratchProjects: true,
  primaryEnvironmentId: ENVIRONMENT_ID,
  resolveEnvironmentLabel: () => null,
});
const keyOf = (id: string) => GROUPS.find((group) => group.id === id)!.projectKey;
const physicalKey = (id: string) =>
  GROUPS.find((group) => group.id === id)!.memberProjects[0]!.physicalProjectKey;

function section(
  name: string,
  options: {
    readonly selected?: string;
    /** Project ids in the manual order; the groups follow it, as useSidebarProjectGroups orders them. */
    readonly manualOrder?: ReadonlyArray<string>;
    /** Pinned project ids. */
    readonly pinned?: ReadonlyArray<string>;
    /** A row whose "…" menu the state opens, copied into the cell: popups portal to the body. */
    readonly menuOf?: string;
  },
): UiState {
  const manualOrder = options.manualOrder?.map((id) =>
    id === ALL_PROJECTS_ROW_KEY ? id : physicalKey(id),
  );
  const groups = (
    options.manualOrder
      ? options.manualOrder.flatMap((id) => GROUPS.filter((group) => group.id === id))
      : GROUPS
  ).map((group) => ({ ...group, pinned: options.pinned?.includes(group.id) ?? false }));
  return {
    name,
    render: () => (
      // The provider's wrapper fills the viewport in the app; a sheet cell fits its rows.
      <SidebarProvider className="min-h-0">
        <div className="flex flex-col">
          <SidebarProjectsSection projectGroups={groups} onAddProject={() => undefined} loaded />
          <div data-popup-copy="" className="ms-8 mt-1 w-44 empty:hidden" />
        </div>
      </SidebarProvider>
    ),
    ...(options.menuOf === undefined ? {} : { settle: openMenu(options.menuOf) }),
    setup: () => {
      const previous = useUiStateStore.getState();
      useUiStateStore.setState({
        sidebarProjectScopeKeys: options.selected ? [keyOf(options.selected)] : [],
        projectOrder: manualOrder ?? [],
      });
      __setClientSettingsForTests({
        ...DEFAULT_CLIENT_SETTINGS,
        sidebarProjectSortOrder: options.manualOrder ? "manual" : "updated_at",
      });
      return () => {
        useUiStateStore.setState({
          sidebarProjectScopeKeys: previous.sidebarProjectScopeKeys,
          projectOrder: previous.projectOrder,
        });
        __setClientSettingsForTests(DEFAULT_CLIENT_SETTINGS);
      };
    },
  };
}

/** Right-clicks the row labeled `label` and copies its open menu into the cell. */
function openMenu(label: string) {
  return async (cell: HTMLElement) => {
    const row = [...cell.querySelectorAll<HTMLElement>("[data-sidebar='menu-button']")].find(
      (candidate) => candidate.textContent?.endsWith(label),
    )!;
    row.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true }));
    const popup = await vi.waitFor(() => {
      const found = [...document.querySelectorAll<HTMLElement>("[role='menu']")].find(
        (menu) => !menu.closest("[data-ui-states-sheet]"),
      );
      if (!found?.hasAttribute("data-open")) throw new Error("The menu is not open");
      return found;
    });
    await Promise.all(
      popup
        .getAnimations({ subtree: true })
        .map((animation) => animation.finished.catch(() => undefined)),
    );
    const copy = popup.cloneNode(true) as HTMLElement;
    copy.removeAttribute("data-starting-style");
    copy.removeAttribute("id");
    for (const property of ["position", "top", "bottom", "left", "right"]) {
      copy.style.removeProperty(property);
    }
    cell.querySelector("[data-popup-copy]")!.append(copy);
  };
}

it("projects-section", async () => {
  await captureUiStateSheet("projects-section", [
    {
      title: "Updated order",
      states: [
        section("default: All projects first", {}),
        section("UpComputer selected: All projects stays first", { selected: "upcomputer" }),
        section("selected project from More: Infra takes the last slot", { selected: "infra" }),
      ],
    },
    {
      title: "Pinned projects",
      states: [
        section("Docs and Infra pinned: above More, after All projects", {
          pinned: ["docs", "infra"],
        }),
        section("UpComputer's menu offers Pin project", { menuOf: "UpComputer" }),
        section("pinned Infra's menu offers Unpin project", {
          pinned: ["docs", "infra"],
          menuOf: "Infra",
        }),
      ],
    },
    {
      title: "Manual order",
      states: [
        section("manual: Docs, All projects and No project dragged up, UpComputer selected", {
          selected: "upcomputer",
          manualOrder: ["docs", ALL_PROJECTS_ROW_KEY, "scratch", "upcomputer", "site", "infra"],
        }),
      ],
    },
  ]);
});
