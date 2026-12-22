import type {
  SidebarRowItemId,
  SidebarRowLayout,
  SidebarRowLine,
  SidebarRowToken,
} from "@t3tools/client-runtime/thread-row-layout";

import { useIssuesShown } from "../issuesSetting/issuesShown";
import { useSubagentsShown } from "../subagentsSetting/subagentsShown";
import { usePullRequestsShown } from "./productFlags";

const LINES: ReadonlyArray<SidebarRowLine> = ["top", "middle", "bottom", "hidden"];

/** Row items whose feature is off for this user, so the layout editor leaves them out. */
export function useSidebarRowItemsOff(): ReadonlySet<SidebarRowItemId> {
  const pullRequestsShown = usePullRequestsShown();
  const issuesShown = useIssuesShown();
  const subagentsShown = useSubagentsShown();
  const off = new Set<SidebarRowItemId>();
  if (!pullRequestsShown) off.add("pullRequest");
  if (!issuesShown) off.add("issues");
  if (!subagentsShown) off.add("subagents");
  return off;
}

/** The layout as the editor shows it: every line without the items of features that are off. */
export function withoutSidebarRowItems(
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
export function withSidebarRowItemsRestored(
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
