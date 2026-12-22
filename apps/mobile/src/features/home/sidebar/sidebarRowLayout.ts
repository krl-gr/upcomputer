import {
  isDefaultSidebarRowLayout,
  resolveSidebarRowLayout,
  storedSidebarRowLayout,
  type SidebarRowItemId,
  type SidebarRowLayout,
  type SidebarRowLine,
  type SidebarRowToken,
  type StoredSidebarRowLayout,
} from "@t3tools/client-runtime/thread-row-layout";
import type { DefaultStoredSidebarRowLayout } from "@t3tools/shared/sidebarRowLayout";

const LINES: ReadonlyArray<SidebarRowLine> = ["top", "middle", "bottom", "hidden"];
const VISIBLE_LINES = ["top", "middle", "bottom"] as const;

/**
 * Up.computer's phone card layout: one clean row with project icon, truncated title (with inline
 * status word), and time or run counts. Every other item starts hidden until the user drags it in.
 */
export const PHONE_DEFAULT_STORED_LAYOUT: DefaultStoredSidebarRowLayout = {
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

/** A saved layout as our cards and the editor see it: phone defaults, items in `off` left out. */
export function phoneRowLayout(
  stored: StoredSidebarRowLayout,
  off: ReadonlySet<SidebarRowItemId>,
): SidebarRowLayout {
  return withoutSidebarRowItems(resolveSidebarRowLayout(stored, PHONE_DEFAULT_STORED_LAYOUT), off);
}

export function isDefaultPhoneRowLayout(stored: StoredSidebarRowLayout): boolean {
  return isDefaultSidebarRowLayout(
    resolveSidebarRowLayout(stored, PHONE_DEFAULT_STORED_LAYOUT),
    PHONE_DEFAULT_STORED_LAYOUT,
  );
}

/**
 * Saves `change` made to the visible layout: items left out because their feature is off go
 * back to where `current` had them, and a layout equal to the phone default saves as `{}`.
 */
export function storedPhoneRowLayoutAfterEdit(
  change: (visible: SidebarRowLayout) => SidebarRowLayout,
  current: StoredSidebarRowLayout,
  off: ReadonlySet<SidebarRowItemId>,
): StoredSidebarRowLayout {
  const saved = resolveSidebarRowLayout(current, PHONE_DEFAULT_STORED_LAYOUT);
  return storedSidebarRowLayout(
    withSidebarRowItemsRestored(change(withoutSidebarRowItems(saved, off)), saved),
    PHONE_DEFAULT_STORED_LAYOUT,
  );
}

/** True when `id` sits on any visible line (`top`, `middle`, or `bottom`). */
export function sidebarRowLayoutHasItem(layout: SidebarRowLayout, id: SidebarRowItemId): boolean {
  return VISIBLE_LINES.some((line) => layout[line].some((token) => token.id === id));
}

export interface EnvironmentCapabilitiesSnapshot {
  readonly environment: {
    readonly capabilities: {
      readonly pullRequests?: boolean;
      readonly issues?: boolean;
    };
  };
}

/**
 * Row items whose feature is off on the phone, so the layout editor and cards leave them out.
 * Running terminals are never tracked on mobile; Pull requests and Linked issues drop out when
 * hidden in Navigation tabs or unsupported by every connected computer, and Subagents while
 * their UI is off.
 */
export function phoneSidebarRowItemsOff(input: {
  readonly hiddenNavigationTabs: ReadonlyArray<string>;
  readonly serverConfigs: Iterable<EnvironmentCapabilitiesSnapshot>;
  readonly subagentsShown: boolean;
}): ReadonlySet<SidebarRowItemId> {
  const off = new Set<SidebarRowItemId>(["terminals"]);
  if (!input.subagentsShown) off.add("subagents");
  const configs = [...input.serverConfigs];
  const hasConnected = configs.length > 0;
  if (
    input.hiddenNavigationTabs.includes("pullRequests") ||
    (hasConnected &&
      configs.every((config) => config.environment.capabilities.pullRequests !== true))
  ) {
    off.add("pullRequest");
  }
  if (
    input.hiddenNavigationTabs.includes("issues") ||
    (hasConnected && configs.every((config) => config.environment.capabilities.issues !== true))
  ) {
    off.add("issues");
  }
  return off;
}

/** The layout as the editor and cards see it: every line without items of features that are off. */
function withoutSidebarRowItems(
  layout: SidebarRowLayout,
  ids: ReadonlySet<SidebarRowItemId>,
): SidebarRowLayout {
  if (ids.size === 0) return layout;
  const keep = (tokens: ReadonlyArray<SidebarRowToken>) =>
    tokens.filter((token) => !ids.has(token.id));
  return {
    top: keep(layout.top),
    middle: keep(layout.middle),
    bottom: keep(layout.bottom),
    hidden: keep(layout.hidden),
    keepLines: layout.keepLines,
  };
}

/**
 * Puts the items an edited view left out back where `saved` had them: on their saved line, right
 * after the item they followed there, so turning a feature back on shows its item where it was.
 * Spacers are never restored, since the editor removes a spacer moved to Hidden.
 */
function withSidebarRowItemsRestored(
  edited: SidebarRowLayout,
  saved: SidebarRowLayout,
): SidebarRowLayout {
  const present = new Set(LINES.flatMap((line) => edited[line].map((token) => token.key)));
  const missing = (token: SidebarRowToken) => token.id !== "spacer" && !present.has(token.key);
  if (!LINES.some((line) => saved[line].some(missing))) return edited;
  const restoreLine = (line: SidebarRowLine) => {
    const tokens = [...edited[line]];
    saved[line].forEach((token, index) => {
      if (!missing(token)) return;
      const before = saved[line]
        .slice(0, index)
        .findLast((candidate) => tokens.some((placed) => placed.key === candidate.key));
      const at = before ? tokens.findIndex((placed) => placed.key === before.key) + 1 : 0;
      tokens.splice(at, 0, token);
    });
    return tokens;
  };
  return {
    top: restoreLine("top"),
    middle: restoreLine("middle"),
    bottom: restoreLine("bottom"),
    hidden: restoreLine("hidden"),
    keepLines: edited.keepLines,
  };
}
