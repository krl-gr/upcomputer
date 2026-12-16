import { describe, expect, it } from "vite-plus/test";

import { MORE_TAB, settingsSlotTab } from "./moreTab";
import {
  effectiveHiddenNavigationTabs,
  enabledNavigationTabs,
  type NavigationTab,
} from "./navigation-tab-order";
import { resolveWorkspaceTabOrder } from "./workspace-tabs-state";

// What the iPhone's native tabs show in the fifth slot, from the same inputs they use.
function fifthSlot(selected: NavigationTab, settingsOpen = false) {
  const order = enabledNavigationTabs(
    resolveWorkspaceTabOrder(undefined),
    effectiveHiddenNavigationTabs([], selected, undefined),
  );
  return settingsSlotTab(order.slice(0, 4), order[4], selected, settingsOpen);
}

describe("the iPhone's fifth tab slot", () => {
  it("shows More, and the pull requests or issues that More opens", () => {
    expect(fifthSlot(MORE_TAB)).toBe(MORE_TAB);
    expect(fifthSlot("pullRequests")).toBe("pullRequests");
    expect(fifthSlot("issues")).toBe("issues");
  });

  it("stays on More while another tab or Settings is open", () => {
    expect(fifthSlot("threads")).toBe(MORE_TAB);
    expect(fifthSlot("notifications")).toBe(MORE_TAB);
    expect(fifthSlot(MORE_TAB, true)).toBe(MORE_TAB);
  });
});
