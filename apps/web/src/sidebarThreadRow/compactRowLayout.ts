import {
  resolveSidebarRowLayout,
  resolveSidebarRowLines,
  type SidebarRowItemId,
  type SidebarRowLayout,
  type SidebarRowToken,
  type SidebarRowVisibleLine,
} from "@t3tools/client-runtime/thread-row-layout";
import {
  DEFAULT_STORED_SIDEBAR_ROW_LAYOUT,
  type DefaultStoredSidebarRowLayout,
} from "@t3tools/shared/sidebarRowLayout";
import type { ProductSurfaceVariant } from "@t3tools/shared/productFlags";

import { readSidebarThreadRowSurface, useSidebarThreadRowSurface } from "./threadListSetting";

/**
 * Our compact row as a layout: project icons, the status and title, and the time at the end. Every
 * other item starts hidden, so untouched settings draw the row as it was before rows could be
 * arranged. The status always sits before the title, so it belongs to the title item here.
 */
export const COMPACT_DEFAULT_STORED_LAYOUT: DefaultStoredSidebarRowLayout = {
  top: ["projectIcon", "title:truncate", "time"],
  middle: [],
  bottom: [],
  hidden: [
    "projectName",
    "environment:wide",
    "branch:wide",
    "terminals",
    "subagents",
    "pullRequest",
    "issues",
    "agents",
  ],
};

export const COMPACT_DEFAULT_LAYOUT = resolveSidebarRowLayout({}, COMPACT_DEFAULT_STORED_LAYOUT);

/** The defaults a saved layout resolves against: ours for the compact list, upstream's otherwise. */
export function sidebarRowLayoutDefaults(
  surface: ProductSurfaceVariant,
): DefaultStoredSidebarRowLayout {
  return surface === "upcomputer"
    ? COMPACT_DEFAULT_STORED_LAYOUT
    : DEFAULT_STORED_SIDEBAR_ROW_LAYOUT;
}

/** The row layout defaults for the thread list the sidebar draws right now. */
export function useSidebarRowLayoutDefaults(): DefaultStoredSidebarRowLayout {
  return sidebarRowLayoutDefaults(useSidebarThreadRowSurface());
}

/** `useSidebarRowLayoutDefaults` read once, outside React (a save handler). */
export function readSidebarRowLayoutDefaults(): DefaultStoredSidebarRowLayout {
  return sidebarRowLayoutDefaults(readSidebarThreadRowSurface());
}

/** Upstream's row variants, which the list passes to either row. */
export type CompactRowVariant = "card" | "slim" | "folder" | "folder-multiline" | "outline";

export interface CompactRowShape {
  /** Items before the title on the title's line. */
  readonly lead: ReadonlyArray<SidebarRowToken>;
  /** Items after the title on its line, without a time that ends it. */
  readonly trail: ReadonlyArray<SidebarRowToken>;
  /** The time ends the title's line, where hover swaps it for the "…" button. */
  readonly timeAtEnd: boolean;
  /** A spacer on the title's line takes the free space, so the title keeps its natural width. */
  readonly titleStretches: boolean;
  readonly titleWraps: boolean;
  /** Lines drawn above and below the title's line, each in order. */
  readonly above: ReadonlyArray<ReadonlyArray<SidebarRowToken>>;
  readonly below: ReadonlyArray<ReadonlyArray<SidebarRowToken>>;
}

const VISIBLE_LINES = ["top", "middle", "bottom"] as const;
// A folder row sits under its project's heading, so its second line leaves out the project.
const FOLDER_ITEMS = new Set<SidebarRowItemId>(["projectIcon", "projectName"]);

/** Lines joined into one keep a spacer only where it separates two items. */
function withoutStraySpacers(tokens: ReadonlyArray<SidebarRowToken>) {
  return tokens.filter(
    (token, index) =>
      token.id !== "spacer" ||
      (index > 0 &&
        index < tokens.length - 1 &&
        tokens[index - 1]?.id !== "spacer" &&
        tokens.slice(index + 1).some((next) => next.id !== "spacer")),
  );
}

/**
 * Where a compact row draws each layout item. The title's line is the row itself; other lines go
 * above or below it, and fold away when the thread has nothing for them. A folder row is one line
 * (the title's), and a two-line folder row joins every other line into one under it.
 */
export function compactRowShape(input: {
  readonly layout: SidebarRowLayout;
  readonly variant: CompactRowVariant;
  /** False when the row has nothing to show for the item, such as no pull request. */
  readonly hasContent: (token: SidebarRowToken) => boolean;
}): CompactRowShape {
  const { layout, variant, hasContent } = input;
  const titleLine: SidebarRowVisibleLine =
    VISIBLE_LINES.find((line) => layout[line].some((token) => token.id === "title")) ?? "middle";
  const titleTokens = layout[titleLine];
  if (variant === "folder" || variant === "folder-multiline") {
    const joined =
      variant === "folder"
        ? []
        : withoutStraySpacers(
            VISIBLE_LINES.filter((line) => line !== titleLine).flatMap((line) =>
              layout[line].filter((token) => !FOLDER_ITEMS.has(token.id)),
            ),
          );
    // The title's line is the row, and the joined line always goes under it.
    const lines = resolveSidebarRowLines({
      lines: { top: titleTokens, middle: [], bottom: joined },
      titleLine: "top",
      keepLines: layout.keepLines.length > 0 ? ["bottom"] : [],
      hasContent,
    });
    return shapeOf(
      layout,
      titleLine,
      lines.top ?? titleTokens,
      [],
      lines.bottom ? [lines.bottom] : [],
    );
  }
  const resolved = resolveSidebarRowLines({
    lines: layout,
    titleLine,
    keepLines: layout.keepLines,
    hasContent,
  });
  const index = VISIBLE_LINES.indexOf(titleLine);
  const present = (lines: ReadonlyArray<SidebarRowVisibleLine>) =>
    lines.flatMap((line) => {
      const tokens = resolved[line];
      return tokens === null ? [] : [tokens];
    });
  return shapeOf(
    layout,
    titleLine,
    resolved[titleLine] ?? titleTokens,
    present(VISIBLE_LINES.slice(0, index)),
    present(VISIBLE_LINES.slice(index + 1)),
  );
}

function shapeOf(
  layout: SidebarRowLayout,
  titleLine: SidebarRowVisibleLine,
  tokens: ReadonlyArray<SidebarRowToken>,
  above: ReadonlyArray<ReadonlyArray<SidebarRowToken>>,
  below: ReadonlyArray<ReadonlyArray<SidebarRowToken>>,
): CompactRowShape {
  // Read from the layout: a provider icon folded in from another line joins before the time.
  const endTime = layout[titleLine].at(-1)?.id === "time" ? layout[titleLine].at(-1) : undefined;
  const line = tokens.filter((token) => token !== endTime);
  const titleAt = line.findIndex((token) => token.id === "title");
  return {
    lead: line.slice(0, Math.max(0, titleAt)),
    trail: line.slice(titleAt + 1),
    timeAtEnd: endTime !== undefined,
    titleStretches: !line.some((token) => token.id === "spacer"),
    titleWraps: line.some((token) => token.id === "title" && token.form === "wrap"),
    above,
    below,
  };
}

/** Whether the row needs more than its one line: other lines, or a title that may wrap. */
export function isMultilineCompactRow(shape: CompactRowShape): boolean {
  return shape.above.length > 0 || shape.below.length > 0 || shape.titleWraps;
}

/**
 * The row's height in rem for `contain-intrinsic-size`: the one-line row's 32px, and 18px for
 * each other line (16px and the 2px gap). A wrapped title is hinted at one line.
 */
export function compactRowHeightRem(shape: CompactRowShape): number {
  return (32 + 18 * (shape.above.length + shape.below.length)) / 16;
}
