import * as NodeCrypto from "@effect/platform-node/NodeCrypto";
import { assert, it } from "@effect/vitest";
import { EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";
import { ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import {
  TaskAgentId,
  TaskAgentRunId,
  TaskId,
  type TaskAgentRun,
} from "@t3tools/tasks-contracts/v1";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import {
  ProjectStoreV2,
  ThreadManagementService,
} from "../../../../apps/server/src/extensionApi.ts";
import { RemoteComputerError, RemoteTaskAgentRuns } from "../agents/RemoteTaskAgentRuns.ts";
import { TaskAgentService } from "../agents/TaskAgentService.ts";
import { BotService } from "../bots/BotService.ts";
import { TaskToolContextResolver } from "../context/TaskToolContextResolver.ts";
import { InboxProject } from "../inbox/InboxProject.ts";
import { InstructionUpdatesService } from "../instructionUpdates/InstructionUpdatesService.ts";
import { TaskPromptSettingsStore } from "../persistence/TaskPromptSettingsStore.ts";
import { TaskRepository } from "../persistence/TaskRepository.ts";
import { TaskScheduleService } from "../schedule/TaskScheduleService.ts";
import { TaskToolService, TaskToolServiceLive } from "./TaskToolService.ts";
import type { TaskToolInvocationContext } from "./TaskToolTypes.ts";
import { TestServerEnvironment } from "../serverEnvironment.testing.ts";

const run: TaskAgentRun = {
  id: TaskAgentRunId.make("run-1"),
  taskId: TaskId.make("task-1"),
  agentId: TaskAgentId.make("dev"),
  threadId: ThreadId.make("thread-here"),
  modelSelection: { instanceId: ProviderInstanceId.make("codex"), model: "gpt-5.4" },
  status: "running",
  startedAt: "2026-12-24T10:00:00.000Z",
  completedAt: null,
  triggerRunId: null,
  continuesRunId: null,
  remoteEnvironmentId: EnvironmentId.make("environment-box"),
  remoteThreadId: ThreadId.make("thread-there"),
};
const away = new RemoteComputerError({ message: "Box is asleep.", final: false, answered: false });
const item = (type: string, text: string) => ({
  type,
  text,
  title: null,
  updatedAt: "2026-12-24T10:01:00.000Z",
});

const event = (kind: string, at: string, agentRunId: string, text: string) => ({
  id: `${agentRunId}:${kind}`,
  taskId: run.taskId,
  kind,
  payload: { text, agentRunId },
  createdAt: at,
});
/** Newest first, as the repository gives them. */
const events = [
  event("task.agent-contact-restored", "2026-12-24T12:00:00.000Z", run.id, "Box answers again."),
  event("task.agent-contact-lost", "2026-12-24T11:30:00.000Z", "run-0", "Can't reach Box."),
  // Appended by an agent, without a payload.
  { ...event("task.agent-waiting", "2026-12-24T11:20:00.000Z", run.id, ""), payload: null },
  event("task.agent-started", "2026-12-24T11:10:00.000Z", run.id, "Started."),
  event("task.agent-contact-lost", "2026-12-24T11:00:00.000Z", run.id, "Can't reach Box."),
];

/** The run tools over one remote run, whose computer answers unless `reachable` is false. */
const calling = (
  name: string,
  args: Record<string, unknown>,
  options: { readonly reachable?: boolean; readonly caller?: Partial<TaskToolInvocationContext> },
) => {
  const sent: string[] = [];
  const reached = options.reachable === false ? Effect.fail(away) : Effect.void;
  const unused = {} as never;
  return Effect.gen(function* () {
    const result = yield* (yield* TaskToolService).call({
      name,
      args,
      context: { source: "provider", mutationPolicy: "allow", ...options.caller },
    });
    return { isError: result.isError, text: result.text, sent };
  }).pipe(
    Effect.provide(
      TaskToolServiceLive.pipe(
        Layer.provide(
          Layer.mergeAll(
            Layer.succeed(TaskRepository, {
              getAgentRunById: () => Effect.succeedSome(run),
              getById: ({ id }: { readonly id: TaskId }) =>
                Effect.succeedSome({ id, title: "Fix the build" }),
              events: ({ kinds }: { readonly kinds: ReadonlyArray<string> }) =>
                Effect.succeed({ events: events.filter(({ kind }) => kinds.includes(kind)) }),
            } as never),
            Layer.succeed(RemoteTaskAgentRuns, {
              chat: () =>
                reached.pipe(
                  Effect.as({ runtimeMode: "auto-accept-edits", interactionMode: "default" }),
                ),
              transcript: () =>
                reached.pipe(
                  Effect.as({
                    items: [
                      item("user_message", "Do it."),
                      item("command_execution", "vp test"),
                      item("error", "Usage limit reached."),
                    ],
                    olderItemsOmitted: true,
                    failed: true,
                  }),
                ),
            } as never),
            Layer.succeed(TaskAgentService, {
              stopRun: () =>
                Effect.succeedSome({
                  ...run,
                  status: "stopped",
                  remoteStop: options.reachable === false ? "unreachable" : null,
                }),
              messageRun: ({ text }: { text: string }) =>
                Effect.sync(() => {
                  sent.push(text);
                  return { ok: true, run, continued: false };
                }),
            } as never),
            TestServerEnvironment,
            Layer.succeed(TaskToolContextResolver, unused),
            Layer.succeed(TaskPromptSettingsStore, unused),
            Layer.succeed(ThreadManagementService, unused),
            Layer.succeed(InboxProject, unused),
            Layer.succeed(TaskScheduleService, unused),
            Layer.succeed(InstructionUpdatesService, unused),
            Layer.succeed(BotService, unused),
            Layer.succeed(ProjectStoreV2, unused),
            NodeCrypto.layer,
          ),
        ),
      ),
    ),
  );
};

it.effect("the transcript of a remote run is read from its computer", () =>
  Effect.gen(function* () {
    const read = yield* calling("agent_run_transcript", { runId: run.id }, {});
    const transcript = JSON.parse(read.text);
    assert.deepInclude(transcript, {
      failureReason: "Usage limit reached.",
      olderEntriesOmitted: true,
    });
    assert.deepStrictEqual(
      transcript.entries.map(({ type, role, kind }: Record<string, unknown>) => [
        type,
        role ?? kind,
      ]),
      [
        ["message", "user"],
        ["activity", "command_execution"],
        ["activity", "error"],
      ],
    );
    const missed = yield* calling("agent_run_transcript", { runId: run.id }, { reachable: false });
    assert.isTrue(missed.isError);
    assert.include(missed.text, "couldn't be read: Box is asleep.");
  }),
);

it.effect("a remote run is read with what happened to its contact, oldest first", () =>
  Effect.gen(function* () {
    const read = yield* calling("agent_run_get", { id: run.id }, {});
    const result = JSON.parse(read.text);
    assert.strictEqual(result.run.id, run.id);
    // The task stays on this computer, so its link names this one.
    assert.strictEqual(
      result.run.taskLink,
      "[Fix the build](t3-citation://v1/environment-here/task/task-1)",
    );
    assert.deepStrictEqual(result.events, [
      {
        at: "2026-12-24T11:00:00.000Z",
        kind: "task.agent-contact-lost",
        text: "Can't reach Box.",
      },
      {
        at: "2026-12-24T12:00:00.000Z",
        kind: "task.agent-contact-restored",
        text: "Box answers again.",
      },
    ]);
  }),
);

it.effect("a stop says when the linked computer has not confirmed it", () =>
  Effect.gen(function* () {
    const stopped = yield* calling("agent_run_stop", { id: run.id }, {});
    assert.notInclude(stopped.text, "may still be working there");
    const owed = yield* calling("agent_run_stop", { id: run.id }, { reachable: false });
    assert.isFalse(owed.isError);
    assert.include(owed.text, "may still be working there");
  }),
);

it.effect("a message to a remote run is limited by the modes of its chat there", () =>
  Effect.gen(function* () {
    const message = (runtimeMode: "approval-required" | "full-access", reachable = true) =>
      calling(
        "agent_run_message",
        { runId: run.id, text: "Hi." },
        { reachable, caller: { live: true, runtimeMode, interactionMode: "default" } },
      );
    assert.deepStrictEqual((yield* message("full-access")).sent, ["Hi."]);
    const refused = yield* message("approval-required");
    assert.include(refused.text, "more permissions (auto-accept-edits)");
    const missed = yield* message("full-access", false);
    assert.include(missed.text, "Nothing was sent");
    assert.deepStrictEqual([...refused.sent, ...missed.sent], []);
  }),
);
