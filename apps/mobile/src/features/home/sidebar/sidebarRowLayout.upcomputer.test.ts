import {
  insertSidebarRowSpacer,
  moveSidebarRowToken,
  resolveSidebarRowLayout,
  type SidebarRowItemId,
  type SidebarRowLayout,
} from "@t3tools/client-runtime/thread-row-layout";
import { describe, expect, it } from "vite-plus/test";

import {
  PHONE_DEFAULT_STORED_LAYOUT,
  isDefaultPhoneRowLayout,
  phoneRowLayout,
  phoneSidebarRowItemsOff,
  sidebarRowLayoutHasItem,
  storedPhoneRowLayoutAfterEdit,
} from "./sidebarRowLayout";

const keys = (layout: SidebarRowLayout) => ({
  top: layout.top.map((token) => token.key),
  middle: layout.middle.map((token) => token.key),
  bottom: layout.bottom.map((token) => token.key),
  hidden: layout.hidden.map((token) => token.key),
});

describe("PHONE_DEFAULT_STORED_LAYOUT", () => {
  it("matches our single-line phone card, and an agent reset ({}) comes back to it", () => {
    const layout = phoneRowLayout({}, new Set());
    expect(layout.top).toEqual([
      { id: "projectIcon", form: null, key: "projectIcon" },
      { id: "title", form: "truncate", key: "title" },
      { id: "time", form: null, key: "time" },
    ]);
    expect(layout.middle).toEqual([]);
    expect(layout.bottom).toEqual([]);
    expect(layout.keepLines).toEqual([]);
    expect(isDefaultPhoneRowLayout({})).toBe(true);
    expect(sidebarRowLayoutHasItem(layout, "time")).toBe(true);
    expect(sidebarRowLayoutHasItem(layout, "pullRequest")).toBe(false);
  });

  it("shows an agent-set layout on our cards", () => {
    const layout = phoneRowLayout(
      { top: ["projectIcon", "title:wrap", "time"], bottom: ["branch:wide", "spacer", "agents"] },
      new Set<SidebarRowItemId>(["terminals"]),
    );
    expect(layout.top[1]?.form).toBe("wrap");
    expect(keys(layout).bottom).toEqual(["branch", "spacer-0", "agents"]);
    expect(isDefaultPhoneRowLayout({ top: ["title"] })).toBe(false);
  });
});

describe("phoneSidebarRowItemsOff", () => {
  const serverWith = (capabilities: { pullRequests?: boolean; issues?: boolean }) => ({
    environment: { capabilities },
  });

  it("always leaves out terminals and keeps PR and issues when enabled", () => {
    const off = phoneSidebarRowItemsOff({
      hiddenNavigationTabs: [],
      serverConfigs: [serverWith({ pullRequests: true, issues: true })],
      subagentsShown: true,
    });
    expect([...off]).toEqual(["terminals"]);
  });

  it("drops pullRequest and issues when hidden in Navigation tabs or unsupported by servers", () => {
    expect([
      ...phoneSidebarRowItemsOff({
        hiddenNavigationTabs: ["pullRequests"],
        serverConfigs: [serverWith({ pullRequests: true, issues: true })],
        subagentsShown: true,
      }),
    ]).toEqual(["terminals", "pullRequest"]);

    expect([
      ...phoneSidebarRowItemsOff({
        hiddenNavigationTabs: ["issues"],
        serverConfigs: [serverWith({ pullRequests: true, issues: true })],
        subagentsShown: true,
      }),
    ]).toEqual(["terminals", "issues"]);

    expect([
      ...phoneSidebarRowItemsOff({
        hiddenNavigationTabs: [],
        serverConfigs: [serverWith({ pullRequests: false, issues: false })],
        subagentsShown: true,
      }),
    ]).toEqual(["terminals", "pullRequest", "issues"]);

    // If any connected server supports a feature, keep its item available.
    expect([
      ...phoneSidebarRowItemsOff({
        hiddenNavigationTabs: [],
        serverConfigs: [
          serverWith({ pullRequests: false, issues: false }),
          serverWith({ pullRequests: true, issues: false }),
        ],
        subagentsShown: true,
      }),
    ]).toEqual(["terminals", "issues"]);
  });
});

describe("subagents item while the Subagents UI is off", () => {
  const off = (subagentsShown: boolean) =>
    phoneSidebarRowItemsOff({ hiddenNavigationTabs: [], serverConfigs: [], subagentsShown });

  it("leaves the item out of the layout, and an edit keeps its saved place", () => {
    const saved = { bottom: ["branch", "subagents", "agents"] };
    expect(keys(phoneRowLayout(saved, off(false))).bottom).toEqual(["branch", "agents"]);
    expect(keys(phoneRowLayout({}, off(false))).hidden).not.toContain("subagents");

    const edited = storedPhoneRowLayoutAfterEdit(
      (view) => moveSidebarRowToken(view, "agents", "bottom", 0),
      saved,
      off(false),
    );
    expect(keys(phoneRowLayout(edited, off(false))).bottom).toEqual(["agents", "branch"]);
    expect(keys(phoneRowLayout(edited, off(true))).bottom).toEqual([
      "agents",
      "branch",
      "subagents",
    ]);
  });
});

describe("storedPhoneRowLayoutAfterEdit", () => {
  const OFF = new Set<SidebarRowItemId>(["terminals", "pullRequest", "issues"]);

  it("leaves off items out of the view and saves an untouched view as default", () => {
    expect(keys(phoneRowLayout({}, OFF)).hidden).toEqual([
      "projectName",
      "environment",
      "branch",
      "subagents",
      "agents",
    ]);
    expect(storedPhoneRowLayoutAfterEdit((view) => view, {}, OFF)).toEqual({});
  });

  it("restores off items at their saved positions after editing other items", () => {
    const stored = storedPhoneRowLayoutAfterEdit(
      (view) => moveSidebarRowToken(view, "branch", "bottom", 0),
      {},
      OFF,
    );
    const saved = resolveSidebarRowLayout(stored, PHONE_DEFAULT_STORED_LAYOUT);
    expect(keys(saved).bottom).toEqual(["branch"]);
    expect(keys(saved).hidden).toEqual([
      "projectName",
      "environment",
      "terminals",
      "subagents",
      "pullRequest",
      "issues",
      "agents",
    ]);
  });

  it("does not restore a spacer removed by moving it to hidden", () => {
    const withSpacer = storedPhoneRowLayoutAfterEdit(
      (view) => insertSidebarRowSpacer(view, "bottom", 0).layout,
      {},
      OFF,
    );
    const spacerKey = phoneRowLayout(withSpacer, OFF).bottom[0]!.key;
    const stored = storedPhoneRowLayoutAfterEdit(
      (view) => moveSidebarRowToken(view, spacerKey, "hidden", 0),
      withSpacer,
      OFF,
    );
    expect(phoneRowLayout(stored, OFF).bottom).toEqual([]);
  });
});
