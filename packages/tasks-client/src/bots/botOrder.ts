import type { Bot } from "@t3tools/tasks-contracts/v1";

type OrderedBot = Pick<Bot, "order">;

/** Whether the bots' computer keeps their order; one on an older version sends none. */
export const keepsBotOrder = (bots: ReadonlyArray<OrderedBot>) =>
  bots.some((bot) => bot.order !== undefined);

/** Whether someone has ordered the computer's bots, on any client. */
export const hasSavedBotOrder = (bots: ReadonlyArray<OrderedBot>) =>
  bots.some((bot) => bot.order != null);

/** The bots as their computer lists them once it saved this order. */
export function botsInOrder(
  bots: ReadonlyArray<Bot>,
  agentIds: ReadonlyArray<string>,
): ReadonlyArray<Bot> {
  const places = new Map(agentIds.map((id, index) => [id, index]));
  const last = agentIds.length;
  // `map` made a new array; Hermes on the phone has no `toSorted` or `toSpliced`.
  return bots
    .map((bot) => ({ ...bot, order: places.get(bot.agent.id) ?? null }))
    .sort((a, b) => (a.order ?? last) - (b.order ?? last));
}

/** The keys with `active` on `over`'s place; unchanged when either is not among them. */
export function moveKey<K extends string>(
  keys: ReadonlyArray<K>,
  active: K,
  over: K,
): ReadonlyArray<K> {
  const from = keys.indexOf(active);
  const to = keys.indexOf(over);
  if (from < 0 || to < 0 || from === to) return keys;
  const moved = [...keys];
  moved.splice(from, 1);
  moved.splice(to, 0, active);
  return moved;
}
