import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { ScopedProjectRef } from "@t3tools/contracts/environment";
import type { Bot } from "@t3tools/tasks-contracts/v1";

/**
 * The bots the sidebar's Projects filter leaves in one environment's Bots section. `scope` is
 * null for All projects; otherwise its projects, with Scratch for "No project". A bot shows when
 * a selected project on its own environment is the one it lives in.
 */
export function botsInProjectScope<B extends Pick<Bot, "projectId">>(
  environmentId: EnvironmentId,
  bots: ReadonlyArray<B>,
  scope: ReadonlyArray<ScopedProjectRef> | null,
): ReadonlyArray<B> {
  if (scope === null) return bots;
  const selected = new Set(
    scope.flatMap((ref) => (ref.environmentId === environmentId ? [ref.projectId] : [])),
  );
  return bots.filter((bot) => selected.has(bot.projectId));
}
