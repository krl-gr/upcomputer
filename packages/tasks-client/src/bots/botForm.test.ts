import { ProjectId, ThreadId } from "@t3tools/contracts/baseSchemas";
import { ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import { BotAppearance, TaskAgentId } from "@t3tools/tasks-contracts/v1";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import { createAutosave } from "./botAutosave.ts";
import {
  botProjectSaveEnded,
  botProjectSent,
  botProjectSynced,
  botWriteInput,
  type BotProjectSync,
  DEFAULT_BOT_INSTRUCTIONS,
  newBotAppearance,
  randomBotAppearance,
  type BotForm,
} from "./botForm.ts";

const form: BotForm = {
  id: TaskAgentId.make("bot:1"),
  name: "Iris",
  appearance: { shape: "capsule", color: "teal", accessory: "none" },
  instructions: DEFAULT_BOT_INSTRUCTIONS,
  projectId: ProjectId.make("project-1"),
  selection: { instanceId: ProviderInstanceId.make("claudeAgent"), model: "claude-opus-5-5" },
  runtimeMode: "full-access",
  memoryMode: "upcomputer",
};

describe("botWriteInput", () => {
  it("waits for a name, instructions, a model and a project", () => {
    expect(botWriteInput({ ...form, name: "  " })).toBeNull();
    expect(botWriteInput({ ...form, instructions: "" })).toBeNull();
    expect(botWriteInput({ ...form, selection: undefined })).toBeNull();
    expect(botWriteInput({ ...form, projectId: null })).toBeNull();
  });

  it("keeps the bot in its one project and the saved agent's other settings", () => {
    const input = botWriteInput(
      { ...form, threadId: ThreadId.make("thread-1") },
      {
        config: {
          role: "Researcher",
          instructions: "old",
          interactionMode: "plan",
          modelSelection: form.selection!,
        },
      },
    );
    expect(input).toMatchObject({
      threadId: "thread-1",
      projectId: "project-1",
      allowedProjectIds: ["project-1"],
      config: {
        role: "Researcher",
        instructions: DEFAULT_BOT_INSTRUCTIONS,
        interactionMode: "plan",
        runtimeMode: "full-access",
      },
    });
    expect(botWriteInput(form)?.config.role).toBe("Personal assistant");
  });
});

describe("randomBotAppearance", () => {
  it("draws from the whole catalog, ends included", () => {
    expect(randomBotAppearance(() => 0)).toEqual({
      shape: "drop",
      color: "gray",
      accessory: "none",
    });
    expect(randomBotAppearance(() => 0.999999)).toEqual({
      shape: "blob",
      color: "navy",
      accessory: "bunny",
    });
  });
});

describe("bot project sync", () => {
  const a = ProjectId.make("project-a");
  const b = ProjectId.make("project-b");
  const c = ProjectId.make("project-c");

  afterEach(() => {
    vi.useRealTimers();
  });

  // The settings form around the real autosave. Each save takes `saveMs`; the bot list loads
  // one fetch at a time, like `createBotLists`, each showing the bot as it was when the fetch
  // started and arriving `fetchMs` later. The server refuses a move to `refused`.
  const setup = (saveMs: number, fetchMs: number, refused?: ProjectId) => {
    let server = a;
    let sync: BotProjectSync = { saved: a, sent: [], saving: false };
    let picked: ProjectId | null = a;
    let fetching = false;
    let again = false;
    const saves: ProjectId[] = [];
    const write = async (projectId: ProjectId) => {
      sync = botProjectSent(sync, projectId);
      saves.push(projectId);
      const saved = Promise.withResolvers<void>();
      setTimeout(() => {
        if (projectId === refused) {
          sync = botProjectSaveEnded(sync, projectId, false);
          saved.reject(new Error("refused"));
          return;
        }
        server = projectId;
        sync = botProjectSaveEnded(sync, projectId, true);
        refresh();
        saved.resolve();
      }, saveMs);
      await saved.promise;
    };
    const autosave = createAutosave<ProjectId>(a, write);
    const pick = (projectId: ProjectId) => {
      picked = projectId;
      autosave.update(picked, write);
      autosave.schedule(0);
    };
    const refresh = () => {
      if (fetching) {
        again = true;
        return;
      }
      fetching = true;
      const shown = server;
      setTimeout(() => {
        fetching = false;
        const next = botProjectSynced(sync, shown, picked);
        sync = next.sync;
        if (next.picked !== picked && next.picked !== null) pick(next.picked);
        if (again) {
          again = false;
          refresh();
        }
      }, fetchMs);
    };
    return {
      saves,
      pick,
      refresh,
      moveElsewhere: (projectId: ProjectId) => {
        server = projectId;
        refresh();
      },
      state: () => ({ server, picked, sent: sync.sent }),
    };
  };

  it("ends on the last pick when the user switches back during a slow save", async () => {
    vi.useFakeTimers();
    const form = setup(100, 20);
    form.pick(b);
    await vi.advanceTimersByTimeAsync(50);
    form.pick(a);
    await vi.advanceTimersByTimeAsync(3000);
    expect(form.saves).toEqual([b, a]);
    expect(form.state()).toEqual({ server: a, picked: a, sent: [] });
  });

  it("ends on the last pick when the user switches back and forth during slow saves", async () => {
    vi.useFakeTimers();
    const form = setup(100, 20);
    form.pick(b);
    await vi.advanceTimersByTimeAsync(50);
    form.pick(a);
    // The save of A is running, and the list still shows B's save.
    await vi.advanceTimersByTimeAsync(100);
    form.pick(b);
    await vi.advanceTimersByTimeAsync(3000);
    expect(form.saves).toEqual([b, a, b]);
    expect(form.state()).toEqual({ server: b, picked: b, sent: [] });
  });

  it("keeps the last pick when a list fetched before the last save arrives after it", async () => {
    vi.useFakeTimers();
    const form = setup(190, 280);
    form.pick(b);
    await vi.advanceTimersByTimeAsync(240);
    form.pick(a);
    await vi.advanceTimersByTimeAsync(310);
    form.pick(b);
    await vi.advanceTimersByTimeAsync(3000);
    expect(form.state()).toEqual({ server: b, picked: b, sent: [] });
  });

  it("follows a move made elsewhere", async () => {
    vi.useFakeTimers();
    const form = setup(100, 20);
    form.moveElsewhere(c);
    await vi.advanceTimersByTimeAsync(3000);
    expect(form.state()).toEqual({ server: c, picked: c, sent: [] });
    expect(form.saves.every((projectId) => projectId === c)).toBe(true);
  });

  it("follows a move elsewhere to a project the list never showed the form's save of", async () => {
    vi.useFakeTimers();
    const form = setup(100, 150);
    form.pick(b);
    await vi.advanceTimersByTimeAsync(50);
    form.pick(a);
    // A fetch started now shows A and arrives after both saves, so B never shows.
    await vi.advanceTimersByTimeAsync(40);
    form.refresh();
    await vi.advanceTimersByTimeAsync(3000);
    expect(form.saves).toEqual([b, a]);
    expect(form.state()).toEqual({ server: a, picked: a, sent: [] });
    form.moveElsewhere(b);
    await vi.advanceTimersByTimeAsync(3000);
    expect(form.state()).toEqual({ server: b, picked: b, sent: [] });
  });

  it("follows a move elsewhere to a project the server refused to the form", async () => {
    vi.useFakeTimers();
    const form = setup(100, 20, b);
    form.pick(b);
    await vi.advanceTimersByTimeAsync(150);
    form.pick(a);
    await vi.advanceTimersByTimeAsync(3000);
    form.moveElsewhere(b);
    await vi.advanceTimersByTimeAsync(3000);
    expect(form.state()).toEqual({ server: b, picked: b, sent: [] });
  });

  it("keeps a pick not saved yet over a move made elsewhere", () => {
    const next = botProjectSynced({ saved: a, sent: [], saving: false }, c, b);
    expect(next).toEqual({ sync: { saved: c, sent: [], saving: false }, picked: b });
  });
});

describe("newBotAppearance", () => {
  const { shape, color } = BotAppearance.fields;
  // Every choice the picker could make, not one lucky draw.
  const looks = (used: Parameters<typeof newBotAppearance>[0]) =>
    Array.from({ length: 200 }, (_, index) => newBotAppearance(used, () => index / 200));

  it("takes a shape and a color no bot has, and no accessory", () => {
    const used = [
      { shape: "star", color: "red" },
      { shape: "blob", color: "teal" },
    ] as const;
    for (const look of looks(used)) {
      expect(["star", "blob"]).not.toContain(look.shape);
      expect(["red", "teal"]).not.toContain(look.color);
      expect(look.accessory).toBe("none");
    }
  });

  it("takes the least used shape and color once every one is taken", () => {
    const used = [
      ...shape.literals.map((value) => ({ shape: value, color: "blue" as const })),
      ...color.literals.map((value) => ({ shape: "star" as const, color: value })),
    ];
    for (const look of looks(used)) {
      expect(look.shape).not.toBe("star");
      expect(look.color).not.toBe("blue");
    }
  });

  it("gives as many bots in a row different looks as there are shapes and colors", () => {
    const made: ReturnType<typeof newBotAppearance>[] = [];
    for (let index = 0; index < 12; index += 1) made.push(newBotAppearance(made));
    expect(new Set(made.map((look) => look.shape)).size).toBe(12);
    expect(new Set(made.map((look) => look.color)).size).toBe(12);
  });
});
