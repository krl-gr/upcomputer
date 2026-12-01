import {
  DEFAULT_SIDEBAR_ROW_LAYOUT,
  type SidebarRowItemId,
  type SidebarRowLayout,
  moveSidebarRowToken,
  resolveSidebarRowLayout,
  storedSidebarRowLayout,
} from "@t3tools/client-runtime/thread-row-layout";
import { describe, expect, it } from "vite-plus/test";

import { withSidebarRowItemsRestored, withoutSidebarRowItems } from "./sidebarRowLayoutFeatures";

const OFF = new Set<SidebarRowItemId>(["pullRequest", "issues"]);
const keys = (layout: SidebarRowLayout) => ({
  top: layout.top.map((token) => token.key),
  middle: layout.middle.map((token) => token.key),
  bottom: layout.bottom.map((token) => token.key),
  hidden: layout.hidden.map((token) => token.key),
});

describe("withoutSidebarRowItems", () => {
  it("leaves out the items of features that are off, on every line", () => {
    const saved = resolveSidebarRowLayout({
      top: ["title", "pullRequest"],
      bottom: ["agents"],
      hidden: ["issues", "branch"],
    });
    // Items the saved layout never mentions take their default line.
    expect(keys(saved).top.slice(0, 2)).toEqual(["title", "pullRequest"]);
    expect(keys(saved).hidden.slice(0, 2)).toEqual(["issues", "branch"]);
    const view = keys(withoutSidebarRowItems(saved, OFF));
    expect(view.top[0]).toBe("title");
    expect(view.hidden).toEqual(["branch"]);
    expect([...view.top, ...view.middle, ...view.bottom, ...view.hidden]).not.toContain(
      "pullRequest",
    );
  });

  it("shows every item while the features are on", () => {
    expect(withoutSidebarRowItems(DEFAULT_SIDEBAR_ROW_LAYOUT, new Set())).toBe(
      DEFAULT_SIDEBAR_ROW_LAYOUT,
    );
  });
});

describe("withSidebarRowItemsRestored", () => {
  const saved = DEFAULT_SIDEBAR_ROW_LAYOUT;
  const view = withoutSidebarRowItems(saved, OFF);
  // The default bottom line, for reference.
  expect(keys(saved).bottom).toEqual([
    "environment",
    "spacer-1",
    "terminals",
    "subagents",
    "pullRequest",
    "issues",
    "agents",
  ]);

  it("saves an untouched view as the saved layout", () => {
    expect(storedSidebarRowLayout(withSidebarRowItemsRestored(view, saved))).toEqual({});
  });

  it("keeps hidden items in place when the item before them moves within the line", () => {
    const edited = moveSidebarRowToken(view, "agents", "bottom", 0);
    expect(keys(withSidebarRowItemsRestored(edited, saved)).bottom).toEqual([
      "agents",
      "environment",
      "spacer-1",
      "terminals",
      "subagents",
      "pullRequest",
      "issues",
    ]);
  });

  it("keeps hidden items on their line when the item before them moves to another line", () => {
    const edited = moveSidebarRowToken(view, "subagents", "top", 0);
    const restored = keys(withSidebarRowItemsRestored(edited, saved));
    expect(restored.top[0]).toBe("subagents");
    expect(restored.bottom).toEqual([
      "environment",
      "spacer-1",
      "terminals",
      "pullRequest",
      "issues",
      "agents",
    ]);
  });

  it("drops a moved item at the visible index the editor showed", () => {
    // The view's bottom line is environment, spacer, terminals, subagents, agents.
    const edited = moveSidebarRowToken(view, "branch", "bottom", 4);
    expect(keys(edited).bottom).toEqual([
      "environment",
      "spacer-1",
      "terminals",
      "subagents",
      "branch",
      "agents",
    ]);
    expect(keys(withSidebarRowItemsRestored(edited, saved))).toMatchObject({
      bottom: [
        "environment",
        "spacer-1",
        "terminals",
        "subagents",
        "pullRequest",
        "issues",
        "branch",
        "agents",
      ],
      hidden: [],
    });
  });

  it("keeps hidden items first when nothing came before them", () => {
    const custom = resolveSidebarRowLayout({
      top: ["title"],
      bottom: ["pullRequest", "agents", "environment"],
      hidden: ["issues", "branch"],
    });
    const edited = moveSidebarRowToken(
      moveSidebarRowToken(withoutSidebarRowItems(custom, OFF), "environment", "bottom", 0),
      "branch",
      "top",
      Number.POSITIVE_INFINITY,
    );
    const restored = keys(withSidebarRowItemsRestored(edited, custom));
    expect(restored.bottom.slice(0, 3)).toEqual(["pullRequest", "environment", "agents"]);
    expect(restored.hidden).toEqual(["issues"]);
  });

  it("does not bring back a spacer the editor removed", () => {
    const edited = moveSidebarRowToken(view, "spacer-1", "hidden", 0);
    const restored = keys(withSidebarRowItemsRestored(edited, saved));
    expect(restored.bottom).toEqual([
      "environment",
      "terminals",
      "subagents",
      "pullRequest",
      "issues",
      "agents",
    ]);
  });

  it("restores the saved place once the feature is on again", () => {
    const edited = moveSidebarRowToken(view, "agents", "top", 0);
    const stored = storedSidebarRowLayout(withSidebarRowItemsRestored(edited, saved));
    const turnedOn = keys(resolveSidebarRowLayout(stored));
    expect(turnedOn.bottom).toEqual([
      "environment",
      "spacer-1",
      "terminals",
      "subagents",
      "pullRequest",
      "issues",
    ]);
  });
});
