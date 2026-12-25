import { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { Bot } from "@t3tools/tasks-contracts/v1";
import * as Schema from "effect/Schema";
import { describe, expect, it } from "vite-plus/test";

import { createSavedBotLists } from "./savedBotLists";

const here = EnvironmentId.make("env-here");
const decodeBot = Schema.decodeSync(Bot);
const encodeList = Schema.encodeSync(
  Schema.fromJsonString(Schema.Struct({ environmentId: Schema.String, bots: Schema.Array(Bot) })),
);

const bot = (name: string) =>
  decodeBot({
    agent: {
      id: `bot-${name.toLowerCase()}`,
      projectId: "project-app",
      name,
      enabled: true,
      startStatuses: [],
      startTags: [],
      startRunStatuses: [],
      config: {
        role: name,
        instructions: "Help.",
        modelSelection: { instanceId: "claudeAgent", model: "claude-opus-5-5" },
      },
      createdAt: "2026-12-01T09:00:00.000Z",
      updatedAt: "2026-12-01T09:00:00.000Z",
    },
    threadId: `chat-${name.toLowerCase()}`,
    projectId: "project-app",
    allowedProjectIds: [],
  });

const nova = bot("Nova");
const researcher = bot("Researcher");

function harness(stored: Record<string, string> = {}) {
  const loaded = Promise.withResolvers<ReadonlyArray<string>>();
  const writes: Array<[EnvironmentId, string]> = [];
  const lists = createSavedBotLists({
    loadAll: () => loaded.promise,
    save: async (environmentId, payload) => {
      writes.push([environmentId, payload]);
      stored[environmentId] = payload;
    },
  });
  let changes = 0;
  lists.subscribe(() => {
    changes += 1;
  });
  /** Ends the launch read with what was stored before it. */
  const finishLoad = async () => {
    loaded.resolve(Object.values(stored));
    await loaded.promise;
    await Promise.resolve();
  };
  return { lists, writes, stored, finishLoad, changes: () => changes };
}

const storedList = (bots: ReadonlyArray<Bot>) => encodeList({ environmentId: here, bots });

describe("saved bot lists", () => {
  it("shows the list saved at the last launch before the computer answers", async () => {
    const first = harness();
    first.lists.save(here, [nova, researcher]);
    expect(first.writes).toHaveLength(1);

    const next = harness({ ...first.stored });
    expect(next.lists.read(here)).toBeNull();
    await next.finishLoad();
    expect(next.lists.read(here)?.map((entry) => entry.agent.name)).toEqual(["Nova", "Researcher"]);
    expect(next.changes()).toBe(1);
  });

  it("replaces the saved list with a refreshed one, so a removed bot disappears", () => {
    const { lists, writes } = harness();
    lists.save(here, [nova, researcher]);
    lists.save(here, [nova]);
    expect(lists.read(here)).toEqual([nova]);
    expect(writes).toHaveLength(2);
    // An unchanged list is not written again.
    lists.save(here, [nova]);
    expect(writes).toHaveLength(2);
  });

  it("keeps a list that loads after a fresher one from replacing it", async () => {
    const { lists, finishLoad } = harness({ [here]: storedList([nova, researcher]) });
    lists.save(here, [nova]);
    await finishLoad();
    expect(lists.read(here)).toEqual([nova]);
  });

  it("forgets a removed computer's list", async () => {
    const { lists, finishLoad } = harness({ [here]: storedList([nova]) });
    lists.forget(here);
    await finishLoad();
    expect(lists.read(here)).toBeNull();
    lists.save(here, [researcher]);
    lists.forget(here);
    expect(lists.read(here)).toBeNull();
  });

  it("ignores a saved list it cannot read", async () => {
    const { lists, finishLoad } = harness({ [here]: "not json" });
    await finishLoad();
    expect(lists.read(here)).toBeNull();
  });
});
