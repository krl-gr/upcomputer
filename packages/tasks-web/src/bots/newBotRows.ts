import type { EnvironmentId, ProjectId, ThreadId } from "@t3tools/contracts/baseSchemas";
import type { ScopedProjectRef } from "@t3tools/contracts/environment";
import type { TaskAgentId } from "@t3tools/tasks-contracts/v1";
import type { DraftId } from "../../../../apps/web/src/composerDraftStore.ts";

/** A new bot nobody has written to: only its unsent chat exists. */
export interface NewBot {
  readonly draftId: DraftId;
  readonly environmentId: EnvironmentId;
  readonly projectId: ProjectId;
  readonly threadId: ThreadId;
  readonly botId: TaskAgentId;
  /** Text or attachments wait in its composer. */
  readonly written: boolean;
}

/**
 * The project a new bot starts in: the first one the sidebar's Projects filter shows, so the bot
 * does not vanish from a filtered list, else the first of all.
 */
export function newBotProject<P extends { readonly environmentId: string; readonly id: string }>(
  options: ReadonlyArray<P>,
  scope: ReadonlyArray<ScopedProjectRef> | null,
): P | undefined {
  return (
    options.find((project) =>
      scope?.some(
        (ref) => ref.environmentId === project.environmentId && ref.projectId === project.id,
      ),
    ) ?? options[0]
  );
}

/**
 * The new bots the Bots section lists: the open one, and those left with something written in the
 * filtered projects. One left untouched is not listed, and one its computer lists has its own row.
 */
export function shownNewBots(input: {
  readonly newBots: ReadonlyArray<NewBot>;
  /** The bots each shown computer lists, archived ones too. */
  readonly lists: ReadonlyArray<{
    readonly environmentId: EnvironmentId;
    readonly bots: ReadonlyArray<{ readonly agent: { readonly id: string } }>;
  }>;
  readonly scope: ReadonlyArray<ScopedProjectRef> | null;
  readonly isOpen: (bot: NewBot) => boolean;
}): ReadonlyArray<NewBot> {
  const { newBots, lists, scope, isOpen } = input;
  return newBots.filter((bot) => {
    const list = lists.find((entry) => entry.environmentId === bot.environmentId);
    if (list === undefined || list.bots.some((saved) => saved.agent.id === bot.botId)) return false;
    if (isOpen(bot)) return true;
    return (
      bot.written &&
      (scope === null ||
        scope.some(
          (ref) => ref.environmentId === bot.environmentId && ref.projectId === bot.projectId,
        ))
    );
  });
}
