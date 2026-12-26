import { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { TaskAgentId } from "@t3tools/tasks-contracts/v1";
import { describe, expect, it } from "vite-plus/test";

import { botOrderKey, carriedOverBotOrder, moveBotInOrder, shownBotOrder } from "./botOrder.ts";

const here = EnvironmentId.make("env-here");
const there = EnvironmentId.make("env-there");
const key = (environmentId: EnvironmentId, id: string) =>
  botOrderKey(environmentId, { agent: { id: TaskAgentId.make(id) } });

/** A computer's list as it sends it: "saved" keeps an order, "none" has none yet, "old" cannot. */
const list = (
  environmentId: EnvironmentId,
  ids: ReadonlyArray<string>,
  order: "saved" | "none" | "old",
  loaded = true,
) => ({
  environmentId,
  loaded,
  bots: ids.map((id, index) => ({
    agent: { id: TaskAgentId.make(id) },
    ...(order === "old" ? {} : { order: order === "saved" ? index : null }),
  })),
});

describe("shownBotOrder", () => {
  it("shows a computer's own order, whatever this browser last had", () => {
    const local = [key(here, "a"), key(here, "b"), key(here, "c")];
    expect(shownBotOrder(local, [list(here, ["c", "a", "b"], "saved")])).toEqual([
      key(here, "c"),
      key(here, "a"),
      key(here, "b"),
    ]);
  });

  it("keeps how this browser mixed two computers while one is reordered elsewhere", () => {
    const local = [key(here, "a"), key(there, "x"), key(here, "b"), key(there, "y")];
    const lists = [list(here, ["b", "a"], "saved"), list(there, ["x", "y"], "saved")];
    expect(shownBotOrder(local, lists)).toEqual([
      key(here, "b"),
      key(there, "x"),
      key(here, "a"),
      key(there, "y"),
    ]);
  });

  it.each(["none", "old"] as const)(
    "keeps this browser's order for a computer with none (%s), new bots at the end",
    (order) => {
      const local = [key(here, "b"), key(here, "deleted"), key(here, "a")];
      expect(shownBotOrder(local, [list(here, ["a", "b", "new"], order)])).toEqual([
        key(here, "b"),
        key(here, "a"),
        key(here, "new"),
      ]);
    },
  );

  it("puts a bot added on an ordered computer after every other bot", () => {
    const local = [key(here, "a"), key(there, "x")];
    const lists = [list(here, ["a", "new"], "saved"), list(there, ["x"], "saved")];
    expect(shownBotOrder(local, lists)).toEqual([
      key(here, "a"),
      key(there, "x"),
      key(here, "new"),
    ]);
  });
});

describe("moveBotInOrder", () => {
  it("has the bot's computer save its new order, archived bots included", () => {
    const lists = [list(here, ["a", "archived", "b"], "saved")];
    const move = moveBotInOrder({
      order: [],
      lists,
      activeKey: key(here, "b"),
      overKey: key(here, "a"),
    });
    expect(move?.computer).toEqual({ environmentId: here, agentIds: ["b", "a", "archived"] });
  });

  it("saves nothing on a computer when only the mix with another one changed", () => {
    const lists = [list(here, ["a"], "saved"), list(there, ["x", "y"], "saved")];
    const move = moveBotInOrder({
      order: [],
      lists,
      activeKey: key(here, "a"),
      overKey: key(there, "x"),
    });
    expect(move).toEqual({
      order: [key(there, "x"), key(here, "a"), key(there, "y")],
      computer: null,
    });
  });

  it("orders an older computer's bots in this browser only", () => {
    const lists = [list(here, ["a", "b"], "old")];
    const move = moveBotInOrder({
      order: [],
      lists,
      activeKey: key(here, "a"),
      overKey: key(here, "b"),
    });
    expect(move).toEqual({ order: [key(here, "b"), key(here, "a")], computer: null });
  });

  it("forgets deleted bots and keeps the places of computers that are not loaded", () => {
    const order = [key(there, "x"), key(here, "deleted"), key(here, "a"), key(here, "b")];
    const lists = [list(here, ["a", "b"], "saved"), list(there, [], "saved", false)];
    const move = moveBotInOrder({
      order,
      lists,
      activeKey: key(here, "b"),
      overKey: key(here, "a"),
    });
    expect(move?.order).toEqual([key(there, "x"), key(here, "b"), key(here, "a")]);
  });

  it("does nothing for a drop on itself or on a bot no longer listed", () => {
    const lists = [list(here, ["a", "b"], "saved")];
    const drop = (overKey: string) =>
      moveBotInOrder({ order: [], lists, activeKey: key(here, "a"), overKey });
    expect(drop(key(here, "a"))).toBeNull();
    expect(drop(key(here, "gone"))).toBeNull();
  });
});

describe("carriedOverBotOrder", () => {
  const local = [key(here, "c"), key(there, "x"), key(here, "a")];

  it("offers this browser's order to a computer nobody ordered yet, all its bots included", () => {
    const { bots } = list(here, ["a", "b", "c"], "none");
    expect(carriedOverBotOrder(here, bots, local)).toEqual(["c", "a", "b"]);
  });

  it("offers nothing to an ordered or older computer, or without an order for its bots", () => {
    expect(carriedOverBotOrder(here, list(here, ["a", "c"], "saved").bots, local)).toBeNull();
    expect(carriedOverBotOrder(here, list(here, ["a", "c"], "old").bots, local)).toBeNull();
    expect(carriedOverBotOrder(here, list(here, ["b"], "none").bots, local)).toBeNull();
  });
});
