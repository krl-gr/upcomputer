import {
  SIDEBAR_ROW_ITEMS,
  insertSidebarRowSpacer,
  isDefaultSidebarRowLayout,
  moveSidebarRowToken,
  newestAgentSidebarRowLayout,
  resolveSidebarRowLayout,
  setSidebarRowLineKept,
  setSidebarRowTokenForm,
  sidebarRowLayoutEditedAt,
  storedSidebarRowLayout,
  type SidebarRowItemId,
  type SidebarRowLayout,
} from "@t3tools/client-runtime/thread-row-layout";
import { describe, expect, it } from "vite-plus/test";

import {
  PHONE_DEFAULT_STORED_LAYOUT,
  phoneSidebarRowItemsOff,
  sidebarRowLayoutHasItem,
  withSidebarRowItemsRestored,
  withoutSidebarRowItems,
} from "./sidebarRowLayout";

const LINES = ["top", "middle", "bottom", "hidden"] as const;
const VISIBLE_LINES = ["top", "middle", "bottom"] as const;
const keys = (layout: SidebarRowLayout) => ({
  top: layout.top.map((token) => token.key),
  middle: layout.middle.map((token) => token.key),
  bottom: layout.bottom.map((token) => token.key),
  hidden: layout.hidden.map((token) => token.key),
});

function random(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), state | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe("PHONE_DEFAULT_STORED_LAYOUT", () => {
  it("matches our single-line phone card by default", () => {
    const layout = resolveSidebarRowLayout({}, PHONE_DEFAULT_STORED_LAYOUT);
    expect(layout.top).toEqual([
      { id: "projectIcon", form: null, key: "projectIcon" },
      { id: "title", form: "truncate", key: "title" },
      { id: "time", form: null, key: "time" },
    ]);
    expect(layout.middle).toEqual([]);
    expect(layout.bottom).toEqual([]);
    expect(layout.keepLines).toEqual([]);
    expect(isDefaultSidebarRowLayout(layout, PHONE_DEFAULT_STORED_LAYOUT)).toBe(true);
    expect(storedSidebarRowLayout(layout, PHONE_DEFAULT_STORED_LAYOUT)).toEqual({});
    expect(sidebarRowLayoutHasItem(layout, "projectIcon")).toBe(true);
    expect(sidebarRowLayoutHasItem(layout, "title")).toBe(true);
    expect(sidebarRowLayoutHasItem(layout, "time")).toBe(true);
    expect(sidebarRowLayoutHasItem(layout, "pullRequest")).toBe(false);
    expect(sidebarRowLayoutHasItem(layout, "branch")).toBe(false);
  });

  it("keeps every item once and round-trips through save after arbitrary edits", () => {
    const next = random(99);
    const pick = <T>(values: ReadonlyArray<T>) => values[Math.floor(next() * values.length)]!;
    for (let run = 0; run < 40; run++) {
      let layout: SidebarRowLayout = resolveSidebarRowLayout({}, PHONE_DEFAULT_STORED_LAYOUT);
      for (let step = 0; step < 15; step++) {
        const allKeys = LINES.flatMap((line) => layout[line].map((token) => token.key));
        const index = pick([0, 1, 3, Number.POSITIVE_INFINITY]);
        layout = pick([
          () => moveSidebarRowToken(layout, pick(allKeys), pick(LINES), index),
          () =>
            setSidebarRowTokenForm(
              layout,
              pick(allKeys),
              pick(["wide", "compact", "truncate", "wrap"] as const),
            ),
          () => {
            const kept = next() < 0.5;
            return setSidebarRowLineKept(
              setSidebarRowLineKept(layout, "middle", kept),
              "bottom",
              kept,
            );
          },
          () => insertSidebarRowSpacer(layout, pick(VISIBLE_LINES), index).layout,
        ])();
        const tokens = LINES.flatMap((line) => layout[line]);
        expect(tokens.filter((token) => token.id !== "spacer")).toHaveLength(
          SIDEBAR_ROW_ITEMS.length - 1,
        );
        expect(layout.hidden.map((token) => token.id)).not.toContain("title");
        expect(layout.hidden.map((token) => token.id)).not.toContain("spacer");
        const saved = storedSidebarRowLayout(layout, PHONE_DEFAULT_STORED_LAYOUT);
        const reloaded = resolveSidebarRowLayout(saved, PHONE_DEFAULT_STORED_LAYOUT);
        expect(storedSidebarRowLayout(reloaded, PHONE_DEFAULT_STORED_LAYOUT)).toEqual(saved);
      }
    }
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
    });
    expect([...off]).toEqual(["terminals"]);
  });

  it("drops pullRequest and issues when hidden in Navigation tabs or unsupported by servers", () => {
    expect([
      ...phoneSidebarRowItemsOff({
        hiddenNavigationTabs: ["pullRequests"],
        serverConfigs: [serverWith({ pullRequests: true, issues: true })],
      }),
    ]).toEqual(["terminals", "pullRequest"]);

    expect([
      ...phoneSidebarRowItemsOff({
        hiddenNavigationTabs: ["issues"],
        serverConfigs: [serverWith({ pullRequests: true, issues: true })],
      }),
    ]).toEqual(["terminals", "issues"]);

    expect([
      ...phoneSidebarRowItemsOff({
        hiddenNavigationTabs: [],
        serverConfigs: [serverWith({ pullRequests: false, issues: false })],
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
      }),
    ]).toEqual(["terminals", "issues"]);
  });
});

describe("withoutSidebarRowItems and withSidebarRowItemsRestored", () => {
  const OFF = new Set<SidebarRowItemId>(["terminals", "pullRequest", "issues"]);
  const saved = resolveSidebarRowLayout({}, PHONE_DEFAULT_STORED_LAYOUT);
  const view = withoutSidebarRowItems(saved, OFF);

  it("drops off items from every line and saves an untouched view as default", () => {
    expect(keys(view).hidden).toEqual([
      "projectName",
      "environment",
      "branch",
      "subagents",
      "agents",
    ]);
    expect(
      storedSidebarRowLayout(withSidebarRowItemsRestored(view, saved), PHONE_DEFAULT_STORED_LAYOUT),
    ).toEqual({});
  });

  it("restores off items at their saved positions after editing other items", () => {
    const edited = moveSidebarRowToken(view, "branch", "bottom", 0);
    const restored = withSidebarRowItemsRestored(edited, saved);
    expect(keys(restored).bottom).toEqual(["branch"]);
    expect(keys(restored).hidden).toEqual([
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
    const withSpacer = insertSidebarRowSpacer(saved, "bottom", 0).layout;
    const spacerKey = withSpacer.bottom[0]!.key;
    const edited = moveSidebarRowToken(
      withoutSidebarRowItems(withSpacer, OFF),
      spacerKey,
      "hidden",
      0,
    );
    const restored = withSidebarRowItemsRestored(edited, withSpacer);
    expect(restored.bottom).toEqual([]);
  });
});

describe("agent-set layouts reaching phone cards", () => {
  it("applies a newer agent layout, respects later local edits, and resets to phone default on {}", () => {
    const agentLayout = {
      top: ["projectIcon", "title:wrap", "time"],
      middle: [],
      bottom: ["branch:wide", "spacer", "agents"],
      hidden: [
        "projectName",
        "environment:wide",
        "terminals",
        "subagents",
        "pullRequest",
        "issues",
      ],
      keep: [] as const,
    };
    const adopted = newestAgentSidebarRowLayout(
      [
        {
          settings: {
            defaultSidebarRowLayout: agentLayout,
            defaultSidebarRowLayoutSetAt: "2026-12-21T10:00:00.000Z",
          },
        },
      ],
      "",
    );
    expect(adopted).toEqual({
      layout: agentLayout,
      setAt: "2026-12-21T10:00:00.000Z",
    });

    const resolved = withoutSidebarRowItems(
      resolveSidebarRowLayout(adopted!.layout, PHONE_DEFAULT_STORED_LAYOUT),
      new Set<SidebarRowItemId>(["terminals"]),
    );
    expect(keys(resolved).top).toEqual(["projectIcon", "title", "time"]);
    expect(resolved.top[1]?.form).toBe("wrap");
    expect(keys(resolved).bottom).toEqual(["branch", "spacer-0", "agents"]);

    // A later local edit advances localSetAt so the earlier agent layout cannot replay.
    const editedAt = sidebarRowLayoutEditedAt(adopted!.setAt, "2026-12-21T10:05:00.000Z");
    expect(
      newestAgentSidebarRowLayout(
        [
          {
            settings: {
              defaultSidebarRowLayout: agentLayout,
              defaultSidebarRowLayoutSetAt: adopted!.setAt,
            },
          },
        ],
        editedAt,
      ),
    ).toBeNull();

    // A newer agent reset ({}) restores our phone default layout.
    const reset = newestAgentSidebarRowLayout(
      [
        {
          settings: {
            defaultSidebarRowLayout: {},
            defaultSidebarRowLayoutSetAt: "2026-12-21T11:00:00.000Z",
          },
        },
      ],
      editedAt,
    );
    expect(reset?.layout).toEqual({});
    const resetResolved = resolveSidebarRowLayout(reset!.layout, PHONE_DEFAULT_STORED_LAYOUT);
    expect(isDefaultSidebarRowLayout(resetResolved, PHONE_DEFAULT_STORED_LAYOUT)).toBe(true);
  });
});
