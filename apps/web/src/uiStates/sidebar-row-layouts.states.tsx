import {
  resolveSidebarRowLayout,
  type SidebarRowLayout,
  type StoredSidebarRowLayout,
} from "@t3tools/client-runtime/thread-row-layout";
import { GitRefName } from "@t3tools/contracts/baseSchemas";
import { ProviderDriverKind, ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import { it, vi } from "vite-plus/test";

import { SidebarDraftBlock } from "../components/sidebar/SidebarDraftBlock";
import {
  DraftId,
  useComposerDraftStore,
  type ComposerThreadDraftState,
  type DraftSessionState,
} from "../composerDraftStore";
import { COMPACT_DEFAULT_STORED_LAYOUT } from "../sidebarThreadRow/compactRowLayout";
import type { CompactRowProviderEntry } from "../sidebarThreadRow/SidebarCompactRowItems";
import type { SidebarCompactThreadRowProps } from "../sidebarThreadRow/SidebarCompactThreadRow";
import { SidebarCompactThreadRow } from "../sidebarThreadRow/SidebarCompactThreadRow";
import {
  ENVIRONMENT_ID,
  MINUTE,
  PROJECT,
  STATUS_WIRE,
  iso,
  threadShell,
} from "./sidebarRowFixtures";
import { noop, threadRowProps, waitForImages } from "./sidebarRowStates";
import { captureUiStateSheet, type UiState } from "./uiStateSheet";

// Data sources, not UI: the projects and server config the app would load.
vi.mock("../state/entities", async (importOriginal) => {
  const fixtures = await import("./sidebarRowFixtures");
  return {
    ...(await importOriginal<Record<string, unknown>>()),
    useProjects: () => fixtures.PROJECTS,
    useServerConfigs: () =>
      new Map([
        [fixtures.ENVIRONMENT_ID, { scratchWorkspaceRoot: fixtures.SCRATCH_WORKSPACE_ROOT }],
      ]),
  };
});

/* Our compact rows drawn from Settings › Sidebar thread rows: the untouched default, edited
 * layouts, a layout an agent set with t3_theme_set, two-line folder rows and group tints. */

const layoutOf = (stored: StoredSidebarRowLayout): SidebarRowLayout =>
  resolveSidebarRowLayout(stored, COMPACT_DEFAULT_STORED_LAYOUT);

const LAYOUTS = {
  default: layoutOf({}),
  detailsBelow: layoutOf({
    top: ["projectIcon", "title", "time"],
    bottom: ["projectName", "spacer", "branch:wide"],
    hidden: ["environment:wide", "terminals", "subagents", "pullRequest", "issues", "agents"],
  }),
  titleFirst: layoutOf({
    top: ["title", "branch:compact", "agents", "time"],
    hidden: [
      "projectIcon",
      "projectName",
      "environment:wide",
      "terminals",
      "subagents",
      "pullRequest",
      "issues",
    ],
  }),
  // As an agent sets it: every item placed once, as t3_theme_set requires.
  agentCard: layoutOf({
    top: ["projectIcon", "projectName", "spacer", "time"],
    middle: ["title"],
    bottom: [
      "environment:wide",
      "spacer",
      "terminals",
      "subagents",
      "pullRequest",
      "issues",
      "agents",
    ],
    hidden: ["branch:wide"],
  }),
};

const PROVIDERS = new Map<string, CompactRowProviderEntry>([
  [
    "codex",
    {
      instanceId: ProviderInstanceId.make("codex"),
      driverKind: ProviderDriverKind.make("codex"),
      displayName: "Codex",
      enabled: true,
    },
  ],
]);

const BRANCH = { branch: GitRefName.make("compact-row-layout") };
const THREADS = [
  threadShell("layout-plain", "Fix flaky checkout test", BRANCH),
  threadShell("layout-working", "Refactor the sidebar list", { ...STATUS_WIRE.Working, ...BRANCH }),
  threadShell("layout-long", "Investigate why the release build ships the public-only server"),
];

function rowsProps(
  layout: SidebarRowLayout,
  overrides: Partial<SidebarCompactThreadRowProps> = {},
): ReadonlyArray<SidebarCompactThreadRowProps> {
  return THREADS.map((thread, index) =>
    threadRowProps(thread, {
      layout,
      variant: "slim",
      environmentLabel: "Studio Mac",
      environmentMachine: "laptop",
      providerEntryByInstanceId: PROVIDERS,
      isActive: index === 0,
      ...overrides,
    }),
  );
}

function rowsState(
  name: string,
  layout: SidebarRowLayout,
  overrides: Partial<SidebarCompactThreadRowProps> = {},
): UiState {
  return {
    name,
    render: () => (
      <ul>
        {rowsProps(layout, overrides).map((props, index, all) => (
          <SidebarCompactThreadRow
            key={props.thread.id}
            {...props}
            lastInGroup={overrides.groupTint ? index === all.length - 1 : undefined}
          />
        ))}
      </ul>
    ),
    settle: (cell) => waitForImages(cell),
  };
}

const DRAFT_ID = DraftId.make("draft-layout-states");
const draftSession: DraftSessionState = {
  threadId: threadShell("draft-layout-thread", "").id,
  environmentId: ENVIRONMENT_ID,
  projectId: PROJECT.id,
  logicalProjectKey: `${ENVIRONMENT_ID}:${PROJECT.id}`,
  createdAt: iso(-5 * MINUTE),
  runtimeMode: "full-access",
  interactionMode: "default",
  branch: null,
  worktreePath: null,
  envMode: "local",
  startFromOrigin: false,
};
const DRAFT: ComposerThreadDraftState = {
  prompt: "Add a dark mode toggle to the settings page",
  images: [],
  files: [],
  nonPersistedImageIds: [],
  persistedAttachments: [],
  terminalContexts: [],
  previewAnnotations: [],
  reviewComments: [],
  threadContexts: [],
  environmentContexts: [],
  replyTo: null,
  modelSelectionByProvider: {},
  activeProvider: null,
  runtimeMode: null,
  interactionMode: null,
};

function draftState(name: string, layout: SidebarRowLayout): UiState {
  const projectKey = `${ENVIRONMENT_ID}:${PROJECT.id}`;
  return {
    name,
    setup: () => {
      const previous = useComposerDraftStore.getState();
      useComposerDraftStore.setState({
        draftsByThreadKey: { [DRAFT_ID]: DRAFT },
        draftThreadsByThreadKey: { [DRAFT_ID]: draftSession },
      });
      return () => useComposerDraftStore.setState(previous);
    },
    render: () => (
      <ul>
        <SidebarDraftBlock
          draftIds={[DRAFT_ID]}
          routeDraftComposer={null}
          terminalLabels={new Map()}
          jumpLabelByDraftId={null}
          projectByKey={new Map([[projectKey, PROJECT]])}
          projectDisplayNameByKey={new Map([[projectKey, PROJECT.title]])}
          routeDraftId={null}
          layout={layout}
          onNavigateToDraft={noop}
          onDraftContextMenu={noop}
          onFileDropDraft={noop}
        />
      </ul>
    ),
    settle: (cell) => waitForImages(cell),
  };
}

it("sidebar-row-layouts", async () => {
  await captureUiStateSheet("sidebar-row-layouts", [
    {
      title: "Thread rows",
      states: [
        rowsState("Default (untouched settings)", LAYOUTS.default),
        rowsState("Edited: project name and branch under the title", LAYOUTS.detailsBelow),
        rowsState("Edited: no icon, branch and provider before the time", LAYOUTS.titleFirst),
        rowsState("Agent t3_theme_set: the card layout", LAYOUTS.agentCard),
      ],
    },
    {
      title: "Two-line folder rows",
      states: [
        rowsState("Folder rows (switch off)", LAYOUTS.detailsBelow, { variant: "folder" }),
        rowsState("Two-line folder rows (switch on)", LAYOUTS.detailsBelow, {
          variant: "folder-multiline",
        }),
        rowsState("Two-line, default layout (no other items)", LAYOUTS.default, {
          variant: "folder-multiline",
        }),
      ],
    },
    {
      title: "Group color background",
      states: [
        rowsState("Rows in a group, tint off", LAYOUTS.default, { variant: "outline" }),
        rowsState("Rows in a group, tint on", LAYOUTS.default, {
          variant: "outline",
          groupTint: "indigo",
        }),
      ],
    },
    {
      title: "New-chat draft row",
      states: [
        draftState("Default", LAYOUTS.default),
        draftState("Edited: project name under the title", LAYOUTS.detailsBelow),
      ],
    },
  ]);
});
