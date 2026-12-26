import { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { TaskAgentId, type Bot, type TaskChange } from "@t3tools/tasks-contracts/v1";
import { describe, expect, it } from "vite-plus/test";

import { createBotLists } from "./botList.ts";

const environmentId = EnvironmentId.make("bot-list-test");
const change = (patch: Partial<TaskChange>): TaskChange => ({
  kind: "changed",
  sequence: 1,
  taskIds: [],
  listChanged: false,
  runsChanged: false,
  rootThreadIds: [],
  ...patch,
});

function harness() {
  const answers: Array<PromiseWithResolvers<ReadonlyArray<Bot>>> = [];
  const saves: Array<PromiseWithResolvers<void>> = [];
  let emit: (change: TaskChange) => void = () => {};
  const lists = createBotLists({
    client: () => ({
      bots: {
        list: () => {
          const answer = Promise.withResolvers<ReadonlyArray<Bot>>();
          answers.push(answer);
          return answer.promise;
        },
        setOrder: () => {
          const save = Promise.withResolvers<void>();
          saves.push(save);
          return save.promise;
        },
      },
      tasks: {
        subscribe: (listener) => {
          emit = listener;
          return () => {};
        },
      },
    }),
  });
  return { answers, saves, lists, emit: (next: TaskChange) => emit(next) };
}

describe("bot lists", () => {
  it("answers a burst of changes during a load with one more request", async () => {
    const { answers, lists, emit } = harness();
    const stop = lists.subscribe(environmentId, () => {});
    emit(change({ kind: "sync" }));
    emit(change({ runsChanged: true }));
    emit(change({ agentsChanged: true }));
    expect(answers).toHaveLength(1);
    answers[0]!.resolve([]);
    await answers[0]!.promise;
    await Promise.resolve();
    expect(answers).toHaveLength(2);
    answers[1]!.resolve([]);
    await answers[1]!.promise;
    expect(lists.read(environmentId).loaded).toBe(true);
    // Task edits never change bots.
    emit(change({ taskIds: ["task-1" as never], listChanged: true }));
    expect(answers).toHaveLength(2);
    stop();
  });

  const a = TaskAgentId.make("a");
  const b = TaskAgentId.make("b");
  const bot = (id: TaskAgentId, order: number | null) => ({ agent: { id }, order }) as Bot;
  /** A shown list that loaded as a, b; `load` answers its next request. */
  async function shownList() {
    const { answers, saves, lists, emit } = harness();
    lists.subscribe(environmentId, () => {});
    const load = async (bots: ReadonlyArray<Bot>) => {
      const answer = answers.at(-1)!;
      answer.resolve(bots);
      await answer.promise;
      await Promise.resolve();
    };
    emit(change({ kind: "sync" }));
    await load([bot(a, null), bot(b, null)]);
    const shown = () => lists.read(environmentId).bots.map(({ agent }) => agent.id);
    return { answers, saves, lists, emit, load, shown };
  }

  it("keeps a new order on screen while a list from before it arrives", async () => {
    const { answers, saves, lists, emit, load, shown } = await shownList();
    const reordered = lists.reorder(environmentId, [b, a]);
    expect(shown()).toEqual(["b", "a"]);
    emit(change({ runsChanged: true }));
    saves[0]!.resolve();
    await reordered;
    // Asked before the save finished, so it may still carry the old order.
    await load([bot(a, null), bot(b, null)]);
    expect(shown()).toEqual(["b", "a"]);
    expect(answers).toHaveLength(3);
    // From here on the computer's list decides, also when another client reordered since.
    await load([bot(a, 0), bot(b, 1)]);
    expect(shown()).toEqual(["a", "b"]);
  });

  it("puts the bots back when the computer does not save the order", async () => {
    const { saves, lists, shown } = await shownList();
    const reordered = lists.reorder(environmentId, [b, a]);
    saves[0]!.reject(new Error("offline"));
    await expect(reordered).rejects.toThrow("offline");
    expect(shown()).toEqual(["a", "b"]);
  });
});
