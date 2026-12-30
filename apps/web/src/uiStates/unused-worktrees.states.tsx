import { RegistryProvider } from "@effect/atom-react";
import { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type {
  StorageCleanupReport,
  StorageCleanupUnusedWorktreeKind,
} from "@t3tools/contracts/settings";
import { it, vi } from "vite-plus/test";
import { userEvent } from "vite-plus/test/browser";

import { UnusedWorktrees } from "../components/settings/UnusedWorktrees";
import { captureUiStateSheet, type UiState } from "./uiStateSheet";

/* Settings, Maintenance: the folders no thread uses, and the dialog a risky removal opens. */

const GIT_WARNINGS = ["Has uncommitted changes: src/login.tsx", "Has an open terminal"];
const FOLDER_WARNINGS = ["Not a Git worktree; removing it deletes its files permanently"];

// Data sources, not UI: the permission and the removal request, which answers by folder name.
vi.mock("../state/server", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../state/server")>();
  const { Atom } = await import("effect/reactivity");
  const allowed = Atom.make(true);
  return {
    ...actual,
    serverEnvironment: {
      ...actual.serverEnvironment,
      removeUnusedWorktree: {
        ...actual.serverEnvironment.removeUnusedWorktree,
        permissionAtom: () => allowed,
      },
    },
  };
});
vi.mock("../state/use-atom-command", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useAtomCommand:
    () =>
    ({ input }: { input: { path: string } }) =>
      input.path.endsWith("slow")
        ? new Promise(() => undefined)
        : Promise.resolve({
            _tag: "Success",
            value: input.path.endsWith("notes")
              ? {
                  status: "needs_confirmation",
                  folderKind: "plain-folder",
                  warnings: FOLDER_WARNINGS,
                }
              : {
                  status: "needs_confirmation",
                  folderKind: "git-worktree",
                  warnings: GIT_WARNINGS,
                },
          }),
}));

function entry(
  path: string,
  bytes: number | null,
  folderKind: StorageCleanupUnusedWorktreeKind = "git-worktree",
): StorageCleanupReport["entries"][number] {
  return {
    kind: "worktree",
    outcome: "kept",
    reason: "No thread uses this worktree",
    path,
    projectPath: null,
    threadId: null,
    threadTitle: null,
    bytes,
    files: null,
    unused: { folderKind },
  };
}

function machine(label: string, entries: StorageCleanupReport["entries"], canRemove = true) {
  return {
    environmentId: EnvironmentId.make(label),
    label,
    canRemove,
    report: {
      trigger: "automatic",
      startedAt: "2026-12-30T12:00:00.000Z",
      finishedAt: "2026-12-30T12:00:01.000Z",
      entries,
      counts: { removed: 0, kept: entries.length, failed: 0 },
      bytesFreed: 0,
      omittedCount: 0,
    } satisfies StorageCleanupReport,
  };
}

const ROOT = "/Users/sam/.upcomputer/worktrees/atlas";
const MIXED = [
  entry(`${ROOT}/fix-login`, 1_480_000_000),
  entry(`${ROOT}/new-nav`, 815_000_000),
  entry("/Users/sam/.upcomputer/scratch/2026-12-02-trip-plan", 4_200_000, "scratch-folder"),
  entry(`${ROOT}/notes`, null, "plain-folder"),
];

function list(
  name: string,
  machines: ReadonlyArray<ReturnType<typeof machine>>,
  settle?: UiState["settle"],
): UiState {
  return {
    name,
    render: () => (
      <RegistryProvider>
        <UnusedWorktrees machines={machines} />
      </RegistryProvider>
    ),
    ...(settle ? { setup: () => () => undefined, settle } : {}),
  };
}

const lastButton = (cell: HTMLElement) =>
  [...cell.querySelectorAll<HTMLButtonElement>("button")].at(-1)!;

/** Opens the dialog for real, copies it below the list, then closes it. */
async function openConfirmation(cell: HTMLElement) {
  await userEvent.click(lastButton(cell));
  const popup = await vi.waitFor(() => {
    const open = document.querySelector<HTMLElement>('[data-slot="alert-dialog-popup"][data-open]');
    if (!open) throw new Error("The confirmation is not open");
    return open;
  });
  await Promise.all(popup.getAnimations({ subtree: true }).map((animation) => animation.finished));
  const copy = popup.cloneNode(true) as HTMLElement;
  // So the next state finds its own open popup, not this copy.
  copy.removeAttribute("data-open");
  copy.style.position = "static";
  copy.style.marginTop = "12px";
  cell.append(copy);
  await userEvent.keyboard("{Escape}");
  await vi.waitFor(() => {
    if (popup.isConnected) throw new Error("The confirmation is still open");
  }, 10_000);
}

const STATES: ReadonlyArray<UiState> = [
  list("worktrees first, then folders that ask", [machine("This Mac", MIXED)]),
  list("two computers: each row names its own", [
    machine("This Mac", MIXED.slice(0, 1)),
    machine("Studio", [entry("/Users/studio/.upcomputer/worktrees/atlas/api-v2", 2_100_000_000)]),
  ]),
  list("removing", [machine("This Mac", [entry(`${ROOT}/slow`, 1_480_000_000)])], async (cell) => {
    await userEvent.click(lastButton(cell));
  }),
  list("an older server: listed, no Remove", [machine("This Mac", MIXED.slice(0, 2), false)]),
  list("a long path and name", [
    machine("This Mac", [
      entry(`${ROOT}/${"fix-the-very-long-branch-name-".repeat(4)}end`, 12_000, "git-worktree"),
    ]),
  ]),
];

const DIALOG_STATES: ReadonlyArray<UiState> = [
  list(
    "a worktree with changes asks first",
    [machine("This Mac", MIXED.slice(0, 1))],
    openConfirmation,
  ),
  list("a plain folder asks first", [machine("This Mac", MIXED.slice(3))], openConfirmation),
];

it("unused-worktrees", async () => {
  await captureUiStateSheet(
    "unused-worktrees",
    [
      { title: "Unused worktrees", states: STATES },
      { title: "Confirmation", states: DIALOG_STATES },
    ],
    { cellWidth: 680 },
  );
  await captureUiStateSheet(
    "unused-worktrees-narrow",
    [{ title: "Unused worktrees, phone width", states: STATES.slice(0, 2) }],
    { cellWidth: 340 },
  );
});
