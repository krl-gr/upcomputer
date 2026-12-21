import {
  resolveSidebarRowLayout,
  storedSidebarRowLayout,
  type SidebarRowLayout,
  type SidebarRowToken,
  type StoredSidebarRowLayout,
} from "@t3tools/client-runtime/thread-row-layout";
import {
  DEFAULT_STORED_SIDEBAR_ROW_LAYOUT,
  sidebarRowLayoutProblem,
} from "@t3tools/shared/sidebarRowLayout";
import { describe, expect, it } from "vite-plus/test";

import {
  COMPACT_DEFAULT_LAYOUT,
  COMPACT_DEFAULT_STORED_LAYOUT,
  type CompactRowShape,
  type CompactRowVariant,
  compactRowHeightRem,
  compactRowShape,
  isMultilineCompactRow,
  sidebarRowLayoutDefaults,
} from "./compactRowLayout";

const ids = (tokens: ReadonlyArray<SidebarRowToken>) => tokens.map((token) => token.id);
const lines = (shape: CompactRowShape) => ({
  lead: ids(shape.lead),
  trail: ids(shape.trail),
  timeAtEnd: shape.timeAtEnd,
  above: shape.above.map(ids),
  below: shape.below.map(ids),
});

function shapeOf(
  stored: StoredSidebarRowLayout,
  options: {
    readonly variant?: CompactRowVariant;
    readonly without?: ReadonlyArray<string>;
  } = {},
) {
  const layout: SidebarRowLayout = resolveSidebarRowLayout(stored, COMPACT_DEFAULT_STORED_LAYOUT);
  return compactRowShape({
    layout,
    variant: options.variant ?? "slim",
    hasContent: (token) => !(options.without ?? []).includes(token.id),
  });
}

describe("compact row layout defaults", () => {
  it("draws untouched settings as the one-line compact row", () => {
    const shape = shapeOf({});
    expect(lines(shape)).toEqual({
      lead: ["projectIcon"],
      trail: [],
      timeAtEnd: true,
      above: [],
      below: [],
    });
    expect(isMultilineCompactRow(shape)).toBe(false);
    expect(shape.titleStretches).toBe(true);
    expect(compactRowHeightRem(shape)).toBe(2);
  });

  it("saves the compact default as {} and resolves {} to it, only for the compact list", () => {
    expect(storedSidebarRowLayout(COMPACT_DEFAULT_LAYOUT, COMPACT_DEFAULT_STORED_LAYOUT)).toEqual(
      {},
    );
    expect(sidebarRowLayoutDefaults("upcomputer")).toBe(COMPACT_DEFAULT_STORED_LAYOUT);
    expect(sidebarRowLayoutDefaults("upstream")).toBe(DEFAULT_STORED_SIDEBAR_ROW_LAYOUT);
    // Upstream's stock card is a real edit for the compact list, so it is saved in full.
    const upstreamCard = resolveSidebarRowLayout({});
    expect(storedSidebarRowLayout(upstreamCard, COMPACT_DEFAULT_STORED_LAYOUT)).not.toEqual({});
  });
});

describe("compactRowShape", () => {
  it("draws items moved onto the title's line, and keeps the time at the end", () => {
    const shape = shapeOf({
      top: ["projectIcon", "projectName", "title", "branch:compact", "time"],
      hidden: ["environment", "terminals", "subagents", "pullRequest", "issues", "agents"],
    });
    expect(lines(shape)).toMatchObject({
      lead: ["projectIcon", "projectName"],
      trail: ["branch"],
      timeAtEnd: true,
    });
    expect(isMultilineCompactRow(shape)).toBe(false);
  });

  it("draws other lines under the title, and the time where the layout puts it", () => {
    const shape = shapeOf({
      top: ["projectIcon", "title"],
      bottom: ["environment", "spacer", "pullRequest", "agents", "time"],
      hidden: ["projectName", "branch", "terminals", "subagents", "issues"],
    });
    expect(lines(shape)).toEqual({
      lead: ["projectIcon"],
      trail: [],
      timeAtEnd: false,
      above: [],
      below: [["environment", "spacer", "pullRequest", "agents", "time"]],
    });
    expect(compactRowHeightRem(shape)).toBe(50 / 16);
  });

  it("draws lines above a title placed in the middle", () => {
    const shape = shapeOf({
      top: ["projectIcon", "projectName", "spacer", "time"],
      middle: ["title"],
      hidden: [
        "environment",
        "branch",
        "terminals",
        "subagents",
        "pullRequest",
        "issues",
        "agents",
      ],
    });
    expect(lines(shape)).toMatchObject({
      lead: [],
      trail: [],
      timeAtEnd: false,
      above: [["projectIcon", "projectName", "spacer", "time"]],
      below: [],
    });
  });

  it("folds a line the thread has nothing for, and its provider icon joins the title's line", () => {
    const stored = {
      top: ["projectIcon", "title", "time"],
      bottom: ["pullRequest", "spacer", "agents"],
      hidden: ["projectName", "environment", "branch", "terminals", "subagents", "issues"],
    };
    expect(lines(shapeOf(stored, { without: ["pullRequest"] }))).toEqual({
      lead: ["projectIcon"],
      trail: ["agents"],
      timeAtEnd: true,
      above: [],
      below: [],
    });
    // "Same height" keeps the line even when it is empty for this thread.
    expect(
      shapeOf({ ...stored, keep: ["middle", "bottom"] }, { without: ["pullRequest"] }).below,
    ).toHaveLength(1);
  });

  it("puts the title beside a spacer at its natural width, and lets a wrapped title grow", () => {
    expect(shapeOf({ top: ["projectIcon", "title", "spacer", "time"] }).titleStretches).toBe(false);
    const wrapped = shapeOf({ top: ["projectIcon", "title:wrap", "time"] });
    expect(wrapped.titleWraps).toBe(true);
    expect(isMultilineCompactRow(wrapped)).toBe(true);
  });

  describe("folder rows", () => {
    const stored = {
      top: ["projectIcon", "projectName", "spacer", "time"],
      middle: ["title"],
      bottom: ["environment", "spacer", "pullRequest", "agents"],
      hidden: ["branch", "terminals", "subagents", "issues"],
    };

    it("draws one line: the title's", () => {
      expect(lines(shapeOf(stored, { variant: "folder" }))).toEqual({
        lead: [],
        trail: [],
        timeAtEnd: false,
        above: [],
        below: [],
      });
    });

    it("adds the other lines as one line under the title, without the project", () => {
      expect(lines(shapeOf(stored, { variant: "folder-multiline" }))).toEqual({
        lead: [],
        trail: [],
        timeAtEnd: false,
        above: [],
        below: [["time", "environment", "spacer", "pullRequest", "agents"]],
      });
    });

    it("adds nothing for the default layout, which places no other items", () => {
      expect(isMultilineCompactRow(shapeOf({}, { variant: "folder-multiline" }))).toBe(false);
    });
  });

  it("follows a layout an agent set with t3_theme_set the same way on either list", () => {
    const agentLayout = {
      top: ["projectIcon", "title", "time"],
      middle: [],
      bottom: ["branch:compact", "spacer", "pullRequest", "issues", "agents"],
      hidden: ["projectName", "environment", "terminals", "subagents"],
    };
    expect(sidebarRowLayoutProblem(agentLayout)).toBeNull();
    expect(resolveSidebarRowLayout(agentLayout, COMPACT_DEFAULT_STORED_LAYOUT)).toEqual(
      resolveSidebarRowLayout(agentLayout),
    );
    expect(lines(shapeOf(agentLayout)).below).toEqual([
      ["branch", "spacer", "pullRequest", "issues", "agents"],
    ]);
  });
});
