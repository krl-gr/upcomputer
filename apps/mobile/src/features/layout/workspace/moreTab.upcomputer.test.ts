import { describe, expect, it } from "vite-plus/test";

import {
  MORE_TAB,
  moreStackCards,
  nativeSlotIcon,
  settingsSlotTab,
  tabOfNativeSlot,
} from "./moreTab";
import {
  effectiveHiddenNavigationTabs,
  enabledNavigationTabs,
  type NavigationTab,
} from "./navigation-tab-order";
import { resolveWorkspaceTabOrder, workspaceTabForNativeSlot } from "./workspace-tabs-state";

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

  it("keeps More under each section it opens, so native Back returns to it", () => {
    expect(moreStackCards(MORE_TAB, false)).toBe("more");
    expect(moreStackCards("pullRequests", false)).toBe("section");
    expect(moreStackCards("issues", false)).toBe("section");
    expect(moreStackCards(MORE_TAB, true)).toBe("section");
    expect(moreStackCards("threads", false)).toBeNull();
  });

  it("opens More, not Settings, and leaves the other slots alone", () => {
    const order = resolveWorkspaceTabOrder(undefined).slice(0, 4);
    const opened = (slot: string) => tabOfNativeSlot(workspaceTabForNativeSlot(order, slot)!);
    expect(opened("settings")).toBe(MORE_TAB);
    expect(opened("first")).toBe("threads");
    expect(opened("fourth")).toBe("notifications");
  });

  it("draws the bar's own icons, and a dot on the bell only while notifications wait", () => {
    const icons = (badged: readonly string[]) =>
      [...resolveWorkspaceTabOrder(undefined).slice(0, 4), "settings" as const].map((tab) =>
        nativeSlotIcon(tab, badged),
      );
    expect(icons([])).toEqual(["chats", "tasks", "limits", "notifications", "more"]);
    expect(icons(["notifications"])[3]).toBe("notifications-badged");
    expect(nativeSlotIcon("pullRequests", ["notifications"])).toBeNull();
  });
});
