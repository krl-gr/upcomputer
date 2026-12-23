import { ProjectId, ProviderInstanceId, ThreadId } from "@t3tools/contracts";
import { TaskAgentId } from "@t3tools/tasks-contracts/v1";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import { createAutosave } from "./botAutosave.ts";
import {
  botProjectSent,
  botProjectSynced,
  botWriteInput,
  type BotProjectSync,
  DEFAULT_BOT_INSTRUCTIONS,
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

  // The settings form around the real autosave: each save takes `saveMs`, and the bot list
  // shows the result `refreshMs` after it.
  const setup = (saveMs: number, refreshMs: number) => {
    let server = a;
    let sync: BotProjectSync = { saved: a, sent: [] };
    let picked: ProjectId | null = a;
    const saves: ProjectId[] = [];
    const write = async (projectId: ProjectId) => {
      sync = botProjectSent(sync, projectId);
      saves.push(projectId);
      const saved = Promise.withResolvers<void>();
      setTimeout(() => {
        server = projectId;
        setTimeout(refresh, refreshMs);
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
      if (server === sync.saved) return;
      const next = botProjectSynced(sync, server, picked);
      sync = next.sync;
      if (next.picked !== picked && next.picked !== null) pick(next.picked);
    };
    return {
      saves,
      pick,
      moveElsewhere: (projectId: ProjectId) => {
        server = projectId;
        refresh();
      },
      state: () => ({ server, picked }),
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
    expect(form.state()).toEqual({ server: a, picked: a });
  });

  it("follows a move made elsewhere", async () => {
    vi.useFakeTimers();
    const form = setup(100, 20);
    form.moveElsewhere(c);
    await vi.advanceTimersByTimeAsync(3000);
    expect(form.state()).toEqual({ server: c, picked: c });
    expect(form.saves.every((projectId) => projectId === c)).toBe(true);
  });

  it("keeps a pick not saved yet over a move made elsewhere", () => {
    const next = botProjectSynced({ saved: a, sent: [] }, c, b);
    expect(next).toEqual({ sync: { saved: c, sent: [] }, picked: b });
  });
});
