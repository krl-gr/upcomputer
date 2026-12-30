import { act, render, type Screen } from "../../../test/render";
import { RegistryProvider } from "@effect/atom-react";
import { DEFAULT_SERVER_SETTINGS, type StorageCleanupReport } from "@t3tools/contracts/settings";
import { type ReactNode } from "react";
import { expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import "~/index.css";

const state = vi.hoisted(() => ({
  settings: {} as typeof DEFAULT_SERVER_SETTINGS,
  targets: [] as Array<{ environmentId: string; settings: typeof DEFAULT_SERVER_SETTINGS }>,
  run: vi.fn(),
  remove: vi.fn(),
  removeAllowed: true,
  update: vi.fn(),
  report: null as StorageCleanupReport | null,
}));

vi.mock(import("../../state/server"), async (original) => {
  const actual = await original();
  const { Atom } = await import("effect/reactivity");
  const report = Atom.make(() => ({ _tag: "Success", value: state.report, waiting: false }));
  const allowed = Atom.make(true);
  const removeAllowed = Atom.make(() => state.removeAllowed);
  return {
    ...actual,
    serverEnvironment: {
      ...actual.serverEnvironment,
      storageCleanupReport: (() => report) as never,
      runStorageCleanup: {
        ...actual.serverEnvironment.runStorageCleanup,
        permissionAtom: () => allowed,
      },
      removeUnusedWorktree: {
        ...actual.serverEnvironment.removeUnusedWorktree,
        permissionAtom: () => removeAllowed,
      },
    },
  };
});
vi.mock(import("../../state/use-atom-command"), async (original) => ({
  ...(await original()),
  useAtomCommand: ((command: { label: string }) =>
    command.label.endsWith("remove-unused-worktree") ? state.remove : state.run) as never,
}));
vi.mock(import("./SettingsScopeContext"), async (original) => ({
  ...(await original()),
  useSettingsScope: (() => {
    const environments = state.targets.map(({ environmentId, settings }) => ({
      environmentId,
      label: environmentId,
      serverConfig: {
        settings,
        environment: {
          capabilities: {
            storageCleanup: true,
            storageCleanupRun: true,
            storageCleanupRemoveUnused: true,
            settledWorktreeCleanup: true,
          },
        },
      },
    }));
    return {
      scope: { kind: "all", environmentIds: environments.map((entry) => entry.environmentId) },
      environment: environments.length === 1 ? environments[0]! : null,
      environments,
      connectedEnvironments: environments,
      targets: state.targets,
      target: null,
    };
  }) as never,
}));
vi.mock(import("./useScopedSettings"), async (original) => ({
  ...(await original()),
  useScopedSettings: (() => state.settings) as never,
  useScopedSettingsMixed: () => false,
  useScopedSettingsWriteAllowed: () => true,
  useUpdateScopedSettings: () => state.update,
  useClearScopedSettings: () => vi.fn(),
}));
vi.mock(import("./settingsLayout"), async (original) => ({
  ...(await original()),
  SettingsPageContainer: (({ children }: { children: ReactNode }) => children) as never,
  SettingsRow: ({ title, description, status, control, children }) => (
    <div>
      <h3>{title}</h3>
      {description}
      {status && (
        <div
          data-testid={`${title === "Delete old browser artifacts" ? "artifact" : "logs"}-retention-status`}
        >
          {status}
        </div>
      )}
      {control}
      {children}
    </div>
  ),
  SettingResetButton: (() => null) as never,
}));
vi.mock(import("../ui/toast"), async (original) => {
  const actual = await original();
  return { ...actual, toastManager: { ...actual.toastManager, add: vi.fn() } };
});

vi.mock("../chat/GlobalVoiceInputIndicator", () => ({ GlobalVoiceInputIndicator: () => null }));

import { AppRouteModal } from "../AppRouteModal";
import { toastManager } from "../ui/toast";
import { StorageCleanupSections } from "./StorageSettings";

function setup() {
  state.settings = {
    ...DEFAULT_SERVER_SETTINGS,
    storageCleanup: {
      worktreeKeepWhen: "uncommitted-changes",
      worktreeAfterDays: null,
      worktreeSettledAfterDays: null,
      worktreeOnMerge: false,
      worktreeOnDelete: false,
      worktreeUnchanged: false,
      browserArtifactsAfterDays: null,
      logsAfterDays: null,
    },
    projectSettingsOverrides: {},
  };
  state.targets = ["env-a", "env-b"].map((environmentId) => ({
    environmentId,
    settings: state.settings,
  }));
  state.report = null;
  state.run.mockReset();
  state.remove.mockReset();
  state.removeAllowed = true;
  vi.mocked(toastManager.add).mockClear();
  state.update.mockReset();
}

const panel = () => (
  <RegistryProvider>
    <StorageCleanupSections />
  </RegistryProvider>
);

const rule = "Delete old browser artifacts";
const ruleSwitch = (screen: Screen) => screen.getByRole("switch", { name: rule });
const daysInput = (screen: Screen) => screen.getByLabelText(`${rule} in days`);
const saves = () => state.update.mock.calls.map(([patch]) => patch.storageCleanup);
const withSavedAge = (days: number) => {
  state.settings = {
    ...state.settings,
    storageCleanup: { ...state.settings.storageCleanup, browserArtifactsAfterDays: days },
  };
};

it("saves a newly enabled retention rule only once its age is committed", async () => {
  setup();
  await using screen = await render(panel());
  await userEvent.click(ruleSwitch(screen));
  expect(state.update).not.toHaveBeenCalled();
  await expect.element(ruleSwitch(screen)).toBeChecked();
  await expect.element(daysInput(screen)).toHaveFocus();

  await userEvent.fill(daysInput(screen), "30");
  await userEvent.keyboard("{Enter}");
  expect(saves()).toEqual([{ browserArtifactsAfterDays: 30 }]);
  await expect.element(daysInput(screen)).toHaveFocus();
  await expect.element(ruleSwitch(screen)).toBeChecked();
});

it("discards an unsaved edit to a saved retention age on Escape without closing Settings", async () => {
  setup();
  withSavedAge(30);
  await using _screen = await render(
    <RegistryProvider>
      <AppRouteModal label="Settings">
        <StorageCleanupSections />
      </AppRouteModal>
    </RegistryProvider>,
    { router: "/settings/storage" },
  );
  const settings = page.getByRole("dialog", { name: "Settings" });
  const input = page.getByLabelText(`${rule} in days`);
  await expect.element(settings).toHaveFocus();

  for (const edit of ["1", "", "+"]) {
    await userEvent.fill(input, edit);
    await userEvent.keyboard("{Escape}");
    await expect.element(settings).toHaveAttribute("data-open");
    await expect.element(input).toHaveValue("30");
    await expect.element(input).toHaveFocus();
    expect(state.update).not.toHaveBeenCalled();
  }

  await userEvent.keyboard("5");
  await expect.element(input).toHaveValue("5");
  await userEvent.keyboard("{Escape}");
  await expect.element(settings).toHaveAttribute("data-open");
  await expect.element(input).toHaveValue("30");
  await expect.element(input).toHaveFocus();
  expect(state.update).not.toHaveBeenCalled();

  const paste = (text: string) =>
    act(() => {
      const clipboardData = new DataTransfer();
      clipboardData.setData("text/plain", text);
      input
        .element()
        .dispatchEvent(
          new ClipboardEvent("paste", { clipboardData, bubbles: true, cancelable: true }),
        );
    });

  await paste("1");
  await expect.element(input).toHaveValue("1");
  await userEvent.keyboard("{Escape}");
  await expect.element(settings).toHaveAttribute("data-open");
  await expect.element(input).toHaveValue("30");
  await expect.element(input).toHaveFocus();
  expect(state.update).not.toHaveBeenCalled();

  await paste("+");
  await expect.element(input).toHaveValue("30");
  await userEvent.keyboard("{Escape}");
  await expect.element(settings).not.toBeInTheDocument();
  expect(state.update).not.toHaveBeenCalled();
});

it("keeps Settings and the typed age open on an IME Escape", async () => {
  setup();
  withSavedAge(30);
  await using _screen = await render(
    <RegistryProvider>
      <AppRouteModal label="Settings">
        <StorageCleanupSections />
      </AppRouteModal>
    </RegistryProvider>,
    { router: "/settings/storage" },
  );
  const settings = page.getByRole("dialog", { name: "Settings" });
  const input = page.getByLabelText(`${rule} in days`);
  await userEvent.fill(input, "5");

  for (const composition of [
    { isComposing: true, keyCode: 27 },
    { isComposing: false, keyCode: 229 },
  ]) {
    await act(() =>
      input.element().dispatchEvent(
        new KeyboardEvent("keydown", {
          key: "Escape",
          ...composition,
          bubbles: true,
          cancelable: true,
        }),
      ),
    );
    await expect.element(settings).toHaveAttribute("data-open");
    await expect.element(input).toHaveValue("5");
  }
  expect(state.update).not.toHaveBeenCalled();
});

it("saves a stepped first age only once it is committed", async () => {
  setup();
  await using screen = await render(panel());
  await userEvent.click(ruleSwitch(screen));
  await userEvent.click(screen.getByRole("button", { name: `Increase ${rule}` }));
  await userEvent.keyboard("{ArrowUp}");
  await expect.element(daysInput(screen)).toHaveValue("10");
  expect(state.update).not.toHaveBeenCalled();
  await userEvent.keyboard("{Enter}");
  expect(saves()).toEqual([{ browserArtifactsAfterDays: 10 }]);
});

const WORKTREES = "/home/sam/.upcomputer/worktrees/atlas";
const unusedEntry = (
  name: string,
  folderKind: "git-worktree" | "scratch-folder" | "plain-folder" = "git-worktree",
): StorageCleanupReport["entries"][number] => ({
  kind: "worktree",
  outcome: "kept",
  reason: "No thread uses this worktree",
  path: `${WORKTREES}/${name}`,
  projectPath: null,
  threadId: null,
  threadTitle: null,
  bytes: 2_097_152,
  files: null,
  unused: { folderKind },
});

function setupUnused(...entries: ReadonlyArray<StorageCleanupReport["entries"][number]>) {
  setup();
  state.targets = state.targets.slice(0, 1);
  state.report = {
    trigger: "automatic",
    startedAt: "2026-12-30T12:00:00.000Z",
    finishedAt: "2026-12-30T12:00:01.000Z",
    entries,
    counts: { removed: 0, kept: entries.length, failed: 0 },
    bytesFreed: 0,
    omittedCount: 0,
  };
}

const success = (value: unknown) => ({ _tag: "Success", value, waiting: false });
const removals = () => state.remove.mock.calls.map(([call]) => call);
const toasts = () => vi.mocked(toastManager.add).mock.calls.map(([toast]) => toast);

it("removes a clean unused worktree without asking", async () => {
  setupUnused(unusedEntry("fix-login"));
  state.remove.mockResolvedValue(success({ status: "removed", bytesFreed: 2_097_152 }));
  await using screen = await render(panel());
  await userEvent.click(screen.getByRole("button", { name: "Remove fix-login" }));
  await expect
    .poll(toasts)
    .toEqual([{ type: "success", title: "Removed fix-login", description: "2.00 MB recovered." }]);
  expect(removals()).toEqual([
    { environmentId: "env-a", input: { path: `${WORKTREES}/fix-login` } },
  ]);
  await expect.element(page.getByRole("alertdialog")).not.toBeInTheDocument();
});

it("removes a folder that needs confirmation only after Remove anyway", async () => {
  setupUnused(unusedEntry("notes", "plain-folder"));
  const warning = "Not a Git worktree; removing it deletes its files permanently";
  state.remove.mockImplementation(async ({ input }: { input: { force?: boolean } }) =>
    success(
      input.force
        ? { status: "removed", bytesFreed: null }
        : { status: "needs_confirmation", folderKind: "plain-folder", warnings: [warning] },
    ),
  );
  await using screen = await render(panel());
  const removeButton = screen.getByRole("button", { name: "Remove notes" });
  const dialog = page.getByRole("alertdialog", { name: "Remove this folder?" });

  await userEvent.click(removeButton);
  await expect.element(dialog.getByText(warning)).toBeVisible();
  await expect.element(dialog.getByText(`${WORKTREES}/notes`)).toBeVisible();
  await userEvent.click(dialog.getByRole("button", { name: "Cancel" }));
  await expect.element(dialog).not.toBeInTheDocument();
  expect(state.remove).toHaveBeenCalledTimes(1);

  await userEvent.click(removeButton);
  await userEvent.click(dialog.getByRole("button", { name: "Remove anyway" }));
  await expect.element(dialog).not.toBeInTheDocument();
  expect(removals().at(-1)).toEqual({
    environmentId: "env-a",
    input: { path: `${WORKTREES}/notes`, force: true },
  });
  await expect.poll(toasts).toEqual([{ type: "success", title: "Removed notes" }]);
});

it("says why a blocked worktree stays", async () => {
  setupUnused(unusedEntry("fix-login"));
  state.remove.mockResolvedValue(
    success({ status: "blocked", reason: "A thread uses this worktree." }),
  );
  await using screen = await render(panel());
  const removeButton = screen.getByRole("button", { name: "Remove fix-login" });
  await userEvent.click(removeButton);
  await expect.poll(toasts).toEqual([
    {
      type: "error",
      title: "Couldn't remove fix-login",
      description: "A thread uses this worktree.",
    },
  ]);
  await expect.element(removeButton).toBeEnabled();
});

it("Remove all clean never forces, skips plain folders and reports what it kept", async () => {
  setupUnused(
    unusedEntry("clean"),
    unusedEntry("dirty"),
    unusedEntry("busy"),
    unusedEntry("notes", "plain-folder"),
    unusedEntry("chat", "scratch-folder"),
  );
  state.remove.mockImplementation(async ({ input }: { input: { path: string } }) =>
    success(
      input.path.endsWith("clean")
        ? { status: "removed", bytesFreed: 2_097_152 }
        : input.path.endsWith("dirty")
          ? {
              status: "needs_confirmation",
              folderKind: "git-worktree",
              warnings: ["Has uncommitted changes"],
            }
          : { status: "blocked", reason: "A thread uses this worktree." },
    ),
  );
  await using screen = await render(panel());
  await userEvent.click(screen.getByRole("button", { name: "Remove all clean" }));
  await expect.poll(toasts).toEqual([
    {
      type: "warning",
      title: "Removed 1 worktree",
      description:
        "2.00 MB recovered. 1 needs confirmation. Use its Remove button. 1 couldn't be removed. A thread uses this worktree.",
    },
  ]);
  expect(removals().map(({ input }) => input)).toEqual(
    ["clean", "dirty", "busy"].map((name) => ({ path: `${WORKTREES}/${name}` })),
  );
  await expect.element(page.getByRole("alertdialog")).not.toBeInTheDocument();
});

it("keeps removal off without permission to change the machine's settings", async () => {
  setupUnused(unusedEntry("fix-login"), unusedEntry("new-nav"));
  state.removeAllowed = false;
  await using screen = await render(panel());
  await expect.element(screen.getByRole("button", { name: "Remove fix-login" })).toBeDisabled();
  await expect.element(screen.getByRole("button", { name: "Remove all clean" })).toBeDisabled();
});
