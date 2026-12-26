import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { hasSavedBotOrder, keepsBotOrder, moveKey } from "@t3tools/tasks-client/bots/botOrder";
import type { TaskAgentId } from "@t3tools/tasks-contracts/v1";
import * as Schema from "effect/Schema";

/**
 * This browser's order over every computer's bots. Each computer keeps the order of its own
 * bots; this one says how different computers' bots mix, and still orders the bots of a computer
 * that keeps none: one on an older version, or one whose bots nobody has moved yet.
 */
export const BOTS_ORDER_STORAGE_KEY = "upcomputer:bots-order";
export const BotsOrder = Schema.Array(Schema.String);

interface OrderedBot {
  readonly agent: { readonly id: TaskAgentId };
  readonly order?: number | null | undefined;
}

interface OrderedList {
  readonly environmentId: EnvironmentId;
  readonly bots: ReadonlyArray<OrderedBot>;
  readonly loaded: boolean;
}

/** A bot's place in the sidebar order: bots are per computer, so the key names both. */
export const botOrderKey = (environmentId: EnvironmentId, bot: OrderedBot) =>
  `${environmentId}:${bot.agent.id}`;

/** The bots in the given order; bots it does not name follow in list order. */
export function orderBots<
  T extends { readonly environmentId: EnvironmentId; readonly bot: OrderedBot },
>(bots: ReadonlyArray<T>, order: ReadonlyArray<string>): ReadonlyArray<T> {
  const ranks = new Map(order.map((key, index) => [key, index]));
  const rank = (item: T) => ranks.get(botOrderKey(item.environmentId, item.bot)) ?? order.length;
  return bots.toSorted((a, b) => rank(a) - rank(b));
}

/**
 * The order the section shows: this browser's, where each computer that keeps an order fills its
 * own places in it. It names every bot of the loaded lists and forgets their deleted ones; keys
 * of computers not loaded now (offline, filtered out, or whose list failed) keep their places
 * for when they show again.
 */
export function shownBotOrder(
  order: ReadonlyArray<string>,
  lists: ReadonlyArray<OrderedList>,
): ReadonlyArray<string> {
  const computers = lists
    .filter((list) => list.loaded)
    .map(({ environmentId, bots }) => {
      const keys = bots.map((bot) => botOrderKey(environmentId, bot));
      return {
        prefix: `${environmentId}:`,
        keys,
        known: new Set(keys),
        saved: hasSavedBotOrder(bots),
      };
    });
  const computerOf = (key: string) => computers.find(({ prefix }) => key.startsWith(prefix));
  const kept = [...new Set(order)].filter((key) => computerOf(key)?.known.has(key) ?? true);
  const named = new Set(kept);
  const places = [
    ...kept,
    ...computers.flatMap(({ keys }) => keys.filter((key) => !named.has(key))),
  ];
  const next = new Map(
    computers.filter(({ saved }) => saved).map(({ prefix, keys }) => [prefix, keys.values()]),
  );
  return places.map((key) => next.get(computerOf(key)?.prefix ?? "")?.next().value ?? key);
}

export interface BotMove {
  /** This browser's order after the move. */
  readonly order: ReadonlyArray<string>;
  /** What the moved bot's computer has to save; null when only the mix of computers changed. */
  readonly computer: {
    readonly environmentId: EnvironmentId;
    readonly agentIds: ReadonlyArray<TaskAgentId>;
  } | null;
}

/** Dropping `activeKey` on `overKey`'s place; null when that moves nothing. */
export function moveBotInOrder(input: {
  readonly order: ReadonlyArray<string>;
  readonly lists: ReadonlyArray<OrderedList>;
  readonly activeKey: string;
  readonly overKey: string;
}): BotMove | null {
  const before = shownBotOrder(input.order, input.lists);
  const order = moveKey(before, input.activeKey, input.overKey);
  if (order === before) return null;
  const list = input.lists.find(({ environmentId, bots }) =>
    bots.some((bot) => botOrderKey(environmentId, bot) === input.activeKey),
  );
  if (!list || !keepsBotOrder(list.bots)) return { order, computer: null };
  const { environmentId } = list;
  const place = (bot: OrderedBot) => order.indexOf(botOrderKey(environmentId, bot));
  const agentIds = list.bots.toSorted((a, b) => place(a) - place(b)).map((bot) => bot.agent.id);
  // A computer nobody ordered yet takes the whole order, moved or not.
  const moved =
    !hasSavedBotOrder(list.bots) || agentIds.some((id, index) => id !== list.bots[index]!.agent.id);
  return { order, computer: moved ? { environmentId, agentIds } : null };
}

/**
 * The order this browser offers a computer whose bots nobody has ordered there: the one the user
 * dragged here before computers kept it. Null when there is none to carry over.
 */
export function carriedOverBotOrder(
  environmentId: EnvironmentId,
  bots: ReadonlyArray<OrderedBot>,
  order: ReadonlyArray<string>,
): ReadonlyArray<TaskAgentId> | null {
  if (!keepsBotOrder(bots) || hasSavedBotOrder(bots)) return null;
  if (!bots.some((bot) => order.includes(botOrderKey(environmentId, bot)))) return null;
  return orderBots(
    bots.map((bot) => ({ environmentId, bot })),
    order,
  ).map(({ bot }) => bot.agent.id);
}
