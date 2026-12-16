import { describe, expect, it, vi } from "vite-plus/test";

const requests = vi.hoisted(() => ({ list: 0 }));

vi.mock("../tasks/tasksRpc", () => ({
  readTasksAccess: () => ({ availability: "enabled", canReadAgents: true }),
  subscribeTasksAccess: () => () => {},
  readTasksClient: () => ({
    bots: {
      list: async () => {
        requests.list += 1;
        return [];
      },
    },
    // A task stream still waiting out its retry delay: it announces nothing.
    tasks: { subscribe: () => () => {} },
  }),
}));
vi.mock("./savedBotLists", () => ({
  savedBotLists: { read: () => null, save: () => {}, subscribe: () => () => {}, version: () => 0 },
}));
vi.mock("../../state/workspace", () => ({ useWorkspaceState: () => ({ environments: [] }) }));

const { subscribeBotLists } = await import("./botsData");

describe("bot lists across a lost connection", () => {
  it("reloads a computer's list when it comes back, without waiting for its task stream", () => {
    const listener = () => {};
    subscribeBotLists("env-a", "env-a", listener)();
    subscribeBotLists("env-a", "", listener)();
    expect(requests.list).toBe(0);
    const stop = subscribeBotLists("env-a", "env-a", listener);
    expect(requests.list).toBe(1);
    stop();
  });

  it("leaves a computer's first connection to its task stream", () => {
    const listener = () => {};
    const before = requests.list;
    subscribeBotLists("env-b", "", listener)();
    subscribeBotLists("env-b", "env-b", listener)();
    expect(requests.list).toBe(before);
  });
});
