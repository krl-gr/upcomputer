import "~/index.css";

import { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import { RightPanelTabs, type RightPanelTabsProps } from "~/components/RightPanelTabs";
import type { RightPanelSurface } from "~/rightPanelStore";
import { render } from "../../test/render";

const TASK_TAB: RightPanelSurface = {
  id: "feature:tasks.task:env:task-1",
  kind: "feature",
  featureSurfaceId: "tasks.task:env:task-1",
};
const FILE_TAB: RightPanelSurface = {
  id: "file:notes.md",
  kind: "file",
  relativePath: "notes.md",
  revealLine: null,
  revealRequestId: 1,
};

it("puts a feature tab's own entries above Close and leaves other tabs' menus alone", async () => {
  const noop = () => {};
  const run = vi.fn();
  const featureTabMenu = vi.fn(async () => [
    { id: "feature:open-source-thread" as const, label: "Open source thread", run },
  ]);
  const props: RightPanelTabsProps = {
    mode: "inline",
    keybindings: [],
    getShortcutContext: () => ({
      terminalFocus: false,
      terminalOpen: false,
      previewFocus: false,
      previewOpen: false,
      isWeb: true,
      isDesktop: false,
    }),
    surfaces: [TASK_TAB, FILE_TAB],
    environmentId: EnvironmentId.make("env"),
    activeSurfaceId: TASK_TAB.id,
    featureTabMenu,
    pendingSurfaceIds: new Set(),
    previewSessions: {},
    desktopByTabId: {},
    terminalLabelsById: new Map(),
    onActivate: noop,
    onCloseSurface: noop,
    onCloseSelectedSurfaces: noop,
    onCloseOtherSurfaces: noop,
    onCloseSurfacesToRight: noop,
    onCloseAllSurfaces: noop,
    onCopyFilePath: noop,
    onAddBrowser: noop,
    onAddBrowserInProfile: noop,
    onAddTerminal: noop,
    onAddDiff: noop,
    onAddFiles: noop,
    onAddPullRequest: noop,
    onAddPullRequests: noop,
    onAddDevice: noop,
    browserAvailable: true,
    terminalAvailable: true,
    diffAvailable: true,
    filesAvailable: true,
    pullRequestAvailable: true,
    pullRequestsAvailable: true,
    deviceAvailable: true,
    children: null,
  };
  await using screen = await render(<RightPanelTabs {...props} />);
  const openMenu = async (tab: string) => {
    await screen.getByRole("button", { name: tab, exact: true }).click({ button: "right" });
    await expect.element(page.getByText("Close all", { exact: true })).toBeVisible();
    return [...document.querySelectorAll('[data-context-menu="true"] button')].map((item) =>
      item.textContent?.trim(),
    );
  };

  const closes = ["Close", "Close others", "Close to the right", "Close all"];
  expect(await openMenu("Task")).toEqual(["Open source thread", ...closes]);
  await page.getByText("Open source thread", { exact: true }).click();
  await vi.waitFor(() => expect(run).toHaveBeenCalledOnce());

  expect(await openMenu("notes.md")).toEqual(["Copy path", ...closes]);
  expect(featureTabMenu).toHaveBeenCalledOnce();
  await userEvent.keyboard("{Escape}");
});
