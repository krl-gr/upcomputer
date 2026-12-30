import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/shell";
import type { ThreadId } from "@t3tools/contracts/baseSchemas";
import type { Bot, TaskAgent } from "@t3tools/tasks-contracts/v1";

/** A bot's own agent: its one trigger is the tag the bot was saved with. */
export const isBotAgent = (agent: Pick<TaskAgent, "id" | "startTags">) =>
  agent.startTags.length === 1 && agent.startTags[0] === `bot:${agent.id}`;

/** An archived bot leaves the lists that offer bots and starts no new work; its chat still answers. */
export const isBotArchived = (bot: { readonly agent: Pick<TaskAgent, "archivedAt"> }) =>
  bot.agent.archivedAt !== null;

/** The bots a list offers: every one that is not archived. */
export const activeBots = <B extends { readonly agent: Pick<TaskAgent, "archivedAt"> }>(
  bots: ReadonlyArray<B>,
) => bots.filter((bot) => !isBotArchived(bot));

/**
 * The bots a chat's `@` offers: all but archived ones and the chat's own bot, which is written
 * to as is.
 */
export const addressableBots = <
  B extends Pick<Bot, "threadId"> & { readonly agent: Pick<TaskAgent, "archivedAt"> },
>(
  bots: ReadonlyArray<B>,
  threadId: ThreadId | null,
) => activeBots(bots).filter((bot) => bot.threadId !== threadId);

/**
 * Whether a thread may be offered as a bot's chat. This leaves out what the server always
 * refuses: hidden threads such as task runs, subagents, archived chats and chats a bot
 * already owns. A busy chat is offered, and the bot page explains why it must wait.
 */
export function canBecomeBotChat(
  thread: Pick<
    EnvironmentThreadShell,
    "id" | "sidebarHidden" | "archivedAt" | "deletedAt" | "lineage"
  >,
  bots: ReadonlyArray<Pick<Bot, "threadId" | "latestTaskRun">>,
) {
  return (
    thread.sidebarHidden !== true &&
    thread.archivedAt === null &&
    thread.deletedAt === null &&
    thread.lineage.relationshipToParent !== "subagent" &&
    !bots.some((bot) => bot.threadId === thread.id || bot.latestTaskRun?.threadId === thread.id)
  );
}

/**
 * One entry per bot: of a shared bot's copies, the one on a computer in reach whose chat was used
 * last, so opening the bot continues where the conversation is. The copies are chats of their
 * own, so each keeps its place in the list it comes from.
 */
export function withoutBotCopies<
  Item extends { readonly environmentId: string; readonly bot: SharedCopy },
>(items: ReadonlyArray<Item>, inReach: (item: Item) => boolean = () => true): ReadonlyArray<Item> {
  const shown = new Map<string, Item>();
  for (const item of items) {
    const { shared, agent } = item.bot;
    const key = shared ? agent.id : `${item.environmentId}:${agent.id}`;
    const other = shown.get(key);
    if (other === undefined || isBetterCopy(item, other, inReach)) shown.set(key, item);
  }
  const kept = new Set(shown.values());
  return items.filter((item) => kept.has(item));
}
type SharedCopy = Pick<Bot, "shared" | "lastMessage"> & { readonly agent: Pick<TaskAgent, "id"> };

const isBetterCopy = <Item extends { readonly bot: SharedCopy }>(
  item: Item,
  other: Item,
  inReach: (item: Item) => boolean,
) =>
  inReach(item) === inReach(other)
    ? (item.bot.lastMessage?.at ?? "") > (other.bot.lastMessage?.at ?? "")
    : inReach(item);
