import "~/index.css";

import { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { expect, it, vi } from "vite-plus/test";

import { RightPanelTabs, type RightPanelTabsProps } from "~/components/RightPanelTabs";
import type { RightPanelSurface } from "~/rightPanelStore";
import { render } from "../../test/render";

const TABS = Array.from({ length: 12 }, (_, index): RightPanelSurface => ({
  id: `browser:tab-${index}`,
  kind: "preview",
  resourceId: `tab-${index}`,
}));

function panel(activeSurfaceId: string) {
  const noop = () => {};
  const props: RightPanelTabsProps = {
    mode: "inline",
    keybindings: [],
    getShortcutContext: () => ({
      terminalFocus: false,
      terminalOpen: false,
      previewFocus: false,
      previewOpen: true,
      isWeb: true,
      isDesktop: false,
    }),
    surfaces: TABS,
    environmentId: EnvironmentId.make("environment-local"),
    activeSurfaceId,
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
  return (
    <div style={{ width: 480 }}>
      <RightPanelTabs {...props} />
    </div>
  );
}

// Up.computer hides upstream's scroll buttons, so the wheel and the active tab must reach every tab.
it("reaches overflowing panel tabs without scroll buttons", async () => {
  await using screen = await render(panel("browser:tab-0"));
  const viewport = document.querySelector<HTMLElement>(
    '[data-right-panel-tabbar] [data-slot="scroll-area-viewport"]',
  )!;
  await vi.waitFor(() => expect(viewport.scrollWidth).toBeGreaterThan(viewport.clientWidth));
  expect(document.querySelector('[aria-label="Scroll panel tabs"]')).toBeNull();

  viewport.dispatchEvent(new WheelEvent("wheel", { deltaY: 120, bubbles: true, cancelable: true }));
  expect(viewport.scrollLeft).toBe(120);

  await screen.rerender(panel("browser:tab-11"));
  const strip = viewport.getBoundingClientRect();
  await vi.waitFor(() => {
    const tab = document.querySelector("[data-active-tab='true']")!.getBoundingClientRect();
    expect(tab.left).toBeGreaterThanOrEqual(strip.left - 1);
    expect(tab.right).toBeLessThanOrEqual(strip.right + 1);
  });
});
