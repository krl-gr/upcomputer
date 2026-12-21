import type { ProjectScript } from "@t3tools/contracts";

import { isProductFeatureShown } from "../product/productFlags";

/*
 * Without the `terminal` flag nothing runs a project action by hand, so only the
 * worktree setup action still runs. Settings then edits that action alone and
 * leaves manual actions stored as they are.
 */
export function showsSetupActionsOnly(): boolean {
  return !isProductFeatureShown("terminal");
}

/** The actions Settings lists: every action, or only setup actions without the terminal. */
export function listedProjectActions(
  scripts: ReadonlyArray<ProjectScript>,
  setupOnly: boolean,
): ReadonlyArray<ProjectScript> {
  return setupOnly ? scripts.filter((script) => script.runOnWorktreeCreate) : scripts;
}
