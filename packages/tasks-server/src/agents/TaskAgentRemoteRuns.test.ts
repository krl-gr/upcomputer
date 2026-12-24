import * as NodeCrypto from "@effect/platform-node/NodeCrypto";
import { assert, it } from "@effect/vitest";
import { EnvironmentId, ProjectId, ProviderInstanceId, RunId, ThreadId } from "@t3tools/contracts";
import * as NodeSqliteClient from "@t3tools/shared/nodeSqliteClient";
import {
  DEFAULT_TASK_PROMPT_SETTINGS,
  EMPTY_TASK_PROMPT_SETTINGS,
  TaskAgentId,
  TaskId,
  type Task,
  type TaskAgent,
  type TaskAgentRun,
} from "@t3tools/tasks-contracts/v1";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Queue from "effect/Queue";
import * as Stream from "effect/Stream";

import {
  ProjectStoreV2,
  runExperimentalFeatureMigrations,
  ThreadManagementService,
} from "../../../../apps/server/src/extensionApi.ts";
import { TaskPromptSettingsStore } from "../persistence/TaskPromptSettingsStore.ts";
import { TaskRepository, type TaskRepositoryShape } from "../persistence/TaskRepository.ts";
import { TaskRepositoryLive } from "../persistence/TaskRepositoryLive.ts";
import { TASK_MIGRATION_CONTRIBUTION } from "../persistence/migrations/index.ts";
import {
  RemoteComputerError,
  RemoteTaskAgentRuns,
  type RemoteRunReply,
  type RemoteRunState,
} from "./RemoteTaskAgentRuns.ts";
import { TaskAgentRunWaits, TaskAgentService, TaskAgentServiceLive } from "./TaskAgentService.ts";

const box = EnvironmentId.make("environment-box");
const threadThere = ThreadId.make("thread-there");
const turn = RunId.make("turn-1");
const at = "2026-12-24T10:00:00.000Z";
const modelSelection = { instanceId: ProviderInstanceId.make("codex"), model: "gpt-5.4" };
const away = new RemoteComputerError({ message: "Box is asleep.", final: false, answered: false });
const refusal = new RemoteComputerError({
  message: "Box has no project with this repository.",
  final: true,
  answered: true,
});

const worker = (id: string, overrides: Partial<TaskAgent> = {}): TaskAgent => ({
  id: TaskAgentId.make(id),
  projectId: null,
  name: id,
  enabled: true,
  startStatuses: ["To Do"],
  startTags: [],
  startRunStatuses: [],
  config: { role: id, modelSelection, instructions: `Instructions of ${id}.` },
  createdAt: at,
  updatedAt: at,
  archivedAt: null,
  runOn: box,
  ...overrides,
});

const block = (result: Record<string, unknown>) =>
  `Finished.\n\n~~~task_agent_result\n${JSON.stringify(result)}\n~~~`;
const ended = (status: "completed" | "failed" = "completed"): RemoteRunState => ({
  type: "ended",
  turnId: turn,
  status,
});

/** The linked computer: each start and look takes its next answer from the test. */
interface Computer {
  readonly launches: Array<string>;
  /** Told once per start the computer was asked for. */
  readonly asked: Queue.Queue<void>;
  readonly launchAnswers: Queue.Queue<Effect.Effect<ThreadId, RemoteComputerError>>;
  readonly looks: Queue.Queue<Effect.Effect<RemoteRunState, RemoteComputerError>>;
  readonly stops: Queue.Queue<ThreadId>;
  replies: ReadonlyArray<RemoteRunReply>;
  failure: string | null;
}

interface Harness {
  readonly computer: Computer;
  readonly repository: TaskRepositoryShape;
  readonly stopRun: (id: TaskAgentRun["id"]) => Effect.Effect<void>;
  readonly createTask: Effect.Effect<Task>;
  /** The task once it satisfies `when`. */
  readonly taskWhen: (when: (task: Task) => boolean) => Effect.Effect<Task>;
  readonly runs: Effect.Effect<ReadonlyArray<TaskAgentRun>>;
}

const taskId = TaskId.make("task-1");

const withComputer = <E>(use: (harness: Harness) => Effect.Effect<void, E>) => {
  const storage = TaskRepositoryLive.pipe(
    Layer.provideMerge(
      Layer.effectDiscard(runExperimentalFeatureMigrations([TASK_MIGRATION_CONTRIBUTION])).pipe(
        Layer.provideMerge(NodeSqliteClient.layer({ filename: ":memory:" })),
      ),
    ),
  );
  return Effect.gen(function* () {
    const computer: Computer = {
      launches: [],
      asked: yield* Queue.unbounded<void>(),
      launchAnswers: yield* Queue.unbounded<Effect.Effect<ThreadId, RemoteComputerError>>(),
      looks: yield* Queue.unbounded<Effect.Effect<RemoteRunState, RemoteComputerError>>(),
      stops: yield* Queue.unbounded<ThreadId>(),
      replies: [],
      failure: null,
    };
    const remote = Layer.succeed(RemoteTaskAgentRuns, {
      computerName: () => Effect.succeedSome("Box"),
      launch: ({ message }) =>
        Effect.suspend(() => {
          computer.launches.push(message);
          return Queue.offer(computer.asked, undefined).pipe(
            Effect.andThen(Effect.flatten(Queue.take(computer.launchAnswers))),
          );
        }),
      wait: () => Effect.flatten(Queue.take(computer.looks)),
      replies: () => Effect.sync(() => computer.replies),
      failure: () => Effect.sync(() => computer.failure),
      stop: ({ threadId }) => Queue.offer(computer.stops, threadId).pipe(Effect.asVoid),
    });
    const service = TaskAgentServiceLive.pipe(
      Layer.provideMerge(
        Layer.mergeAll(
          remote,
          Layer.succeed(TaskPromptSettingsStore, {
            get: Effect.succeed({
              ...DEFAULT_TASK_PROMPT_SETTINGS,
              taskExecution: "Shared rules.",
            }),
            getProject: () => Effect.succeed({ settings: EMPTY_TASK_PROMPT_SETTINGS, revision: 0 }),
          } as never),
          Layer.succeed(ThreadManagementService, {
            dispatch: () => Effect.succeed({}),
            sendToThread: () => Effect.void,
            getThreadRecords: () => Effect.fail("no chat here"),
            streamDomainEvents: Stream.never,
          } as never),
          Layer.succeed(ProjectStoreV2, { getShell: () => Effect.succeedNone } as never),
          Layer.succeed(TaskAgentRunWaits, {
            resultGraceMs: 1,
            unreachablePasses: 1,
            remoteRetryMs: 1,
          }),
          NodeCrypto.layer,
        ),
      ),
    );
    yield* Effect.gen(function* () {
      const repository = yield* TaskRepository;
      const agents = yield* TaskAgentService;
      const read = repository.getById({ id: taskId }).pipe(Effect.map(Option.getOrThrow));
      yield* use({
        computer,
        repository,
        stopRun: (id) =>
          // oxlint-disable-next-line effecttsgo/any-unknown-in-error-context -- the service's own error type
          agents.stopRun({ id }).pipe(Effect.orDie, Effect.asVoid),
        createTask: repository
          .upsert({
            id: taskId,
            projectId: ProjectId.make("project-1"),
            title: "Fix it",
            description: "The description.",
            output: null,
            status: "To Do",
            priority: null,
            createdBy: "test",
            assigneeAgentRunId: null,
            sourceThreadId: null,
            sourceRunId: null,
            metadata: null,
            tags: [],
            createdAt: at,
            updatedAt: at,
            archivedAt: null,
          })
          .pipe(
            Effect.tap((task) =>
              agents.scheduleTaskChanged({ task, reason: "created" }).pipe(Effect.orDie),
            ),
            Effect.orDie,
          ),
        // Every change of the task is announced, starting with a sync, so nothing is missed.
        taskWhen: (when) =>
          repository.changes.pipe(
            Stream.mapEffect(() => read),
            Stream.filter(when),
            Stream.runHead,
            Effect.map(Option.getOrThrow),
            Effect.orDie,
          ),
        runs: repository.searchAgentRuns({ taskId }).pipe(Effect.orDie),
      });
    }).pipe(Effect.provide(service));
  }).pipe(Effect.provide(storage), Effect.scoped);
};

const started = Effect.succeed(threadThere);
const settled = (task: Task) => task.assigneeAgentRunId === null;

it.live("a run on a linked computer reports back to its task, and the reviewer starts here", () =>
  withComputer(({ computer, repository, createTask, taskWhen, runs }) =>
    Effect.gen(function* () {
      yield* repository.upsertAgent(worker("dev"));
      yield* repository.upsertAgent(
        worker("reviewer", { startStatuses: ["In Review"], runOn: null }),
      );
      yield* repository.setMachineNote({ environmentId: box, note: "Node is in /opt/node.", at });
      yield* createTask;
      yield* Queue.offer(computer.launchAnswers, started);
      const working = yield* taskWhen((task) => task.status === "In Progress");
      const run = Option.getOrThrow(
        yield* repository.findActiveAgentRunForTaskAgent({
          taskId,
          agentId: TaskAgentId.make("dev"),
        }),
      );
      assert.strictEqual(working.assigneeAgentRunId, run.id);
      assert.strictEqual(run.environmentId, box);
      assert.strictEqual(run.remoteThreadId, threadThere);
      const [message] = computer.launches;
      for (const part of [
        "Instructions of dev.",
        "Shared rules.",
        "The description.",
        "Node is in /opt/node.",
        "Code on Box:",
      ])
        assert.include(message, part);
      assert.notInclude(message, "with task_update, as your last call");

      computer.replies = [
        {
          turnId: turn,
          text: block({
            status: "In Review",
            output: "# Done\n\nCode on Box: /srv/app, branch fix, commit abc",
            summary: "Fixed it.",
            blocked: false,
            events: [{ kind: "decision", message: "Kept the old name." }],
          }),
        },
      ];
      yield* Queue.offer(computer.looks, Effect.succeed({ type: "working", questions: [] }));
      yield* Queue.offer(computer.looks, Effect.succeed(ended()));
      const done = yield* taskWhen((task) => task.status === "In Review");
      assert.strictEqual(done.output, "# Done\n\nCode on Box: /srv/app, branch fix, commit abc");
      const { events } = yield* repository.events({ taskId, limit: 50 });
      assert.include(events.find(({ kind }) => kind === "task.agent-result.decision")?.payload, {
        message: "Kept the old name.",
      });
      yield* taskWhen(
        ({ assigneeAgentRunId }) => assigneeAgentRunId !== null && assigneeAgentRunId !== run.id,
      );
      const [review] = (yield* runs).filter(({ id }) => id !== run.id);
      assert.strictEqual(review?.environmentId, null);
      assert.strictEqual(computer.launches.length, 1);
    }),
  ),
);

it.live("a start the linked computer refuses fails the task with the reason", () =>
  withComputer(({ computer, repository, createTask, taskWhen, runs }) =>
    Effect.gen(function* () {
      yield* repository.upsertAgent(worker("dev"));
      yield* Queue.offer(computer.launchAnswers, Effect.fail(refusal));
      yield* createTask;
      const failed = yield* taskWhen((task) => task.status === "Failed");
      assert.include(
        failed.output,
        "Couldn't start dev on Box: Box has no project with this repository. To retry, move the task back to a status its worker starts on.",
      );
      assert.deepStrictEqual(
        (yield* runs).map(({ status }) => status),
        ["failed"],
      );
    }),
  ),
);

it.live(
  "a computer that is away never ends the run: it starts and is followed once it answers",
  () =>
    withComputer(({ computer, repository, createTask, taskWhen, runs }) =>
      Effect.gen(function* () {
        yield* repository.upsertAgent(worker("dev"));
        for (let attempt = 0; attempt < 7; attempt += 1)
          yield* Queue.offer(computer.launchAnswers, Effect.fail(away));
        yield* Queue.offer(computer.launchAnswers, started);
        yield* createTask;
        yield* taskWhen((task) => task.status === "In Progress");
        computer.replies = [
          { turnId: turn, text: block({ status: "To Verify", summary: "Done." }) },
        ];
        yield* Queue.offer(computer.looks, Effect.fail(away));
        yield* Queue.offer(computer.looks, Effect.succeed(ended()));
        const done = yield* taskWhen(settled);
        assert.strictEqual(done.status, "To Verify");
        assert.strictEqual(done.output, "Done.");
        assert.deepStrictEqual(
          (yield* runs).map(({ status }) => status),
          ["completed"],
        );
      }),
    ),
);

it.live("a result without a status asks the person instead of leaving the task In Progress", () =>
  withComputer(({ computer, repository, createTask, taskWhen }) =>
    Effect.gen(function* () {
      yield* repository.upsertAgent(worker("dev"));
      yield* Queue.offer(computer.launchAnswers, started);
      computer.replies = [{ turnId: turn, text: block({ summary: "Done." }) }];
      yield* Queue.offer(computer.looks, Effect.succeed(ended()));
      yield* createTask;
      assert.strictEqual((yield* taskWhen((task) => task.output !== null)).status, "Needs You");
    }),
  ),
);

it.live("a run that failed there, or ended without a result, fails here", () =>
  Effect.forEach(
    [
      { look: ended("failed"), failure: "Usage limit reached.", expected: "Usage limit reached." },
      { look: ended(), failure: null, expected: "didn't report a result" },
    ],
    ({ look, failure, expected }) =>
      withComputer(({ computer, repository, createTask, taskWhen }) =>
        Effect.gen(function* () {
          yield* repository.upsertAgent(worker("dev"));
          computer.failure = failure;
          computer.replies = [{ turnId: turn, text: "I stopped." }];
          yield* Queue.offer(computer.launchAnswers, started);
          yield* Queue.offerAll(computer.looks, [Effect.succeed(look), Effect.succeed(look)]);
          yield* createTask;
          assert.include((yield* taskWhen((task) => task.status === "Failed")).output, expected);
        }),
      ),
  ),
);

it.live("stopping a run stops its chat there, also when it was still starting", () =>
  Effect.forEach([true, false], (confirmed) =>
    withComputer(({ computer, repository, stopRun, createTask, taskWhen, runs }) =>
      Effect.gen(function* () {
        yield* repository.upsertAgent(worker("dev"));
        if (confirmed) yield* Queue.offer(computer.launchAnswers, started);
        yield* createTask;
        yield* Queue.take(computer.asked);
        if (confirmed) yield* taskWhen((task) => task.status === "In Progress");
        const [run] = yield* runs;
        yield* stopRun(run!.id);
        if (!confirmed) yield* Queue.offer(computer.launchAnswers, started);
        assert.strictEqual(yield* Queue.take(computer.stops), threadThere);
        const [stopped] = yield* runs;
        assert.strictEqual(stopped?.status, "stopped");
      }),
    ),
  ),
);
