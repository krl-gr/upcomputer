import type { ProjectScript } from "@t3tools/contracts/project";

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

/** Whether the selected checkouts list different actions. Hidden manual actions do not count. */
export function listedProjectActionsDiffer(
  targetScripts: ReadonlyArray<ReadonlyArray<ProjectScript>>,
  scripts: ReadonlyArray<ProjectScript>,
  setupOnly: boolean,
): boolean {
  const listed = JSON.stringify(listedProjectActions(scripts, setupOnly));
  return targetScripts.some(
    (candidate) => JSON.stringify(listedProjectActions(candidate, setupOnly)) !== listed,
  );
}

/*
 * The server runs only the first setup action, and saving another demotes every
 * existing one to a hidden manual action in each selected checkout. So adding is
 * blocked while any selected checkout already has one.
 */
export function blocksAnotherSetupAction(
  targetScripts: ReadonlyArray<ReadonlyArray<ProjectScript>>,
  setupOnly: boolean,
): boolean {
  return (
    setupOnly && targetScripts.some((candidate) => listedProjectActions(candidate, true).length > 0)
  );
}
