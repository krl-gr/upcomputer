import * as NodeCrypto from "@effect/platform-node/NodeCrypto";
import { assert, it } from "@effect/vitest";
import {
  EnvironmentId,
  ProjectId,
  RunId,
  RuntimeRequestId,
  ThreadId,
} from "@t3tools/contracts/baseSchemas";
import { ProviderInstanceId } from "@t3tools/contracts/providerInstance";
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
import * as Clock from "effect/Clock";
import * as Context from "effect/Context";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Queue from "effect/Queue";
import * as Scope from "effect/Scope";
import * as SqlClient from "effect/sql/SqlClient";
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
import {
  type MessageRunResult,
  TaskAgentRunWaits,
  TaskAgentService,
  TaskAgentServiceLive,
} from "./TaskAgentService.ts";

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

const working = (
  waitingFor: "approval" | "answer" | null = null,
  questions: ReadonlyArray<RuntimeRequestId> = [],
): RemoteRunState => ({ type: "working", waitingFor, questions });

/** The linked computer: each start and look takes its next answer from the test. */
interface Computer {
  readonly launches: Array<string>;
  /** Told once per start the computer was asked for. */
  readonly asked: Queue.Queue<void>;
  readonly launchAnswers: Queue.Queue<Effect.Effect<ThreadId, RemoteComputerError>>;
  readonly looks: Queue.Queue<Effect.Effect<RemoteRunState, RemoteComputerError>>;
  readonly stops: Queue.Queue<ThreadId>;
  readonly sent: Array<string>;
  /** Told once per stop that did not get through. */
  readonly missedStops: Queue.Queue<void>;
  /** Told once per look at the chat before a message. */
  readonly chatReads: Queue.Queue<void>;
  /** Whether that look hangs instead of failing. */
  hangs: boolean;
  /** Why the chat of a start that was never confirmed can't be found. */
  unconfirmed: RemoteComputerError | null;
  /** Whether messages and stops from here get through. */
  reachable: boolean;
  replies: ReadonlyArray<RemoteRunReply>;
  failure: string | null;
}

interface Harness {
  readonly computer: Computer;
  readonly repository: TaskRepositoryShape;
  readonly stopRun: (id: TaskAgentRun["id"]) => Effect.Effect<TaskAgentRun>;
  readonly messageRun: (id: TaskAgentRun["id"], text: string) => Effect.Effect<MessageRunResult>;
  readonly saveAgent: (agent: TaskAgent) => Effect.Effect<void>;
  readonly archiveTask: Effect.Effect<void>;
  /** Closes this computer's app and opens it again. */
  readonly restart: Effect.Effect<void>;
  /** The kinds of the task's events, oldest first. */
  readonly history: Effect.Effect<ReadonlyArray<string>>;
  readonly createTask: (output?: string) => Effect.Effect<Task>;
  /** A change a person makes to the task while the run works. */
  readonly editTask: (change: { status?: string; output?: string }) => Effect.Effect<void>;
  /** The task once it satisfies `when`. */
  readonly taskWhen: (when: (task: Task) => boolean) => Effect.Effect<Task>;
  readonly runs: Effect.Effect<ReadonlyArray<TaskAgentRun>>;
}

const taskId = TaskId.make("task-1");

const withComputer = <E>(
  use: (harness: Harness) => Effect.Effect<void, E>,
  waits: { readonly remoteLostMs?: number; readonly remoteGiveUpMs?: number } = {},
) => {
  const storage = TaskRepositoryLive.pipe(
    Layer.provideMerge(
      Layer.effectDiscard(runExperimentalFeatureMigrations([TASK_MIGRATION_CONTRIBUTION])).pipe(
        Layer.provideMerge(NodeSqliteClient.layer({ filename: ":memory:" })),
      ),
    ),
  );
  return Effect.gen(function* () {
    const services = yield* Effect.context<TaskRepository | SqlClient.SqlClient | Scope.Scope>();
    const computer: Computer = {
      launches: [],
      asked: yield* Queue.unbounded<void>(),
      launchAnswers: yield* Queue.unbounded<Effect.Effect<ThreadId, RemoteComputerError>>(),
      looks: yield* Queue.unbounded<Effect.Effect<RemoteRunState, RemoteComputerError>>(),
      stops: yield* Queue.unbounded<ThreadId>(),
      sent: [],
      missedStops: yield* Queue.unbounded<void>(),
      chatReads: yield* Queue.unbounded<void>(),
      hangs: false,
      unconfirmed: null,
      reachable: true,
      replies: [],
      failure: null,
    };
    const reached = Effect.suspend(() => (computer.reachable ? Effect.void : Effect.fail(away)));
    const remote = Layer.succeed(RemoteTaskAgentRuns, {
      computerName: () => Effect.succeedSome("Box"),
      launch: ({ message, sending }) =>
        sending.pipe(
          Effect.andThen(
            Effect.suspend(() => {
              computer.launches.push(message);
              return Queue.offer(computer.asked, undefined);
            }),
          ),
          Effect.andThen(Effect.flatten(Queue.take(computer.launchAnswers))),
        ),
      unconfirmedChat: () =>
        reached.pipe(
          Effect.tapError(() => Queue.offer(computer.missedStops, undefined)),
          Effect.andThen(
            Effect.suspend(() =>
              computer.unconfirmed === null
                ? Effect.succeed(threadThere)
                : Effect.fail(computer.unconfirmed),
            ),
          ),
        ),
      chat: () =>
        Queue.offer(computer.chatReads, undefined).pipe(
          Effect.andThen(Effect.suspend(() => (computer.hangs ? Effect.never : reached))),
          Effect.as({
            runtimeMode: "full-access",
            interactionMode: "default",
            needsApproval: false,
          }),
        ),
      send: (_target, message) =>
        reached.pipe(
          Effect.andThen(
            Effect.sync(() => {
              computer.sent.push(message);
            }),
          ),
        ),
      transcript: () => Effect.die("not read here"),
      wait: () => Effect.flatten(Queue.take(computer.looks)),
      replies: () => Effect.sync(() => computer.replies),
      failure: () => Effect.sync(() => computer.failure),
      stop: ({ threadId }) =>
        reached.pipe(
          Effect.tapError(() => Queue.offer(computer.missedStops, undefined)),
          Effect.andThen(Queue.offer(computer.stops, threadId)),
          Effect.asVoid,
        ),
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
            remoteLostMs: 60_000,
            remoteGiveUpMs: 60_000,
            ...waits,
          }),
          NodeCrypto.layer,
        ),
      ),
    );
    const open = Effect.gen(function* () {
      const scope = yield* Effect.acquireRelease(Scope.make(), (closing) =>
        Scope.close(closing, Exit.void),
      );
      const built = yield* Layer.buildWithScope(service, scope);
      return { scope, agents: Context.get(built, TaskAgentService) };
    });
    let app = yield* open;
    const repository = yield* TaskRepository;
    const read = repository.getById({ id: taskId }).pipe(Effect.map(Option.getOrThrow));
    yield* use({
      computer,
      repository,
      stopRun: (id) =>
        // oxlint-disable-next-line effecttsgo/any-unknown-in-error-context -- the service's own error type
        app.agents.stopRun({ id }).pipe(Effect.map(Option.getOrThrow), Effect.orDie),
      // oxlint-disable-next-line effecttsgo/any-unknown-in-error-context -- the service's own error type
      messageRun: (id, text) => app.agents.messageRun({ id, text }).pipe(Effect.orDie),
      saveAgent: (agent) =>
        repository
          .upsertAgent(agent)
          .pipe(
            Effect.andThen(app.agents.scheduleAgentChanged({ agent, reason: "upserted" })),
            Effect.orDie,
          ),
      archiveTask: repository
        .setArchived({ ids: [taskId], archived: true, actor: { type: "person" } })
        .pipe(
          Effect.andThen(read),
          Effect.flatMap((task) => app.agents.scheduleTaskChanged({ task, reason: "archived" })),
          Effect.orDie,
        ),
      restart: Effect.gen(function* () {
        yield* Scope.close(app.scope, Exit.void);
        app = yield* open.pipe(Effect.provideContext(services));
        // oxlint-disable-next-line effecttsgo/any-unknown-in-error-context -- the service's own error type
        yield* app.agents.recover.pipe(Effect.orDie);
      }),
      history: repository.events({ taskId, limit: 100 }).pipe(
        Effect.map(({ events }) => events.map(({ kind }) => kind).toReversed()),
        Effect.orDie,
      ),
      createTask: (output) =>
        repository
          .upsert({
            id: taskId,
            projectId: ProjectId.make("project-1"),
            title: "Fix it",
            description: "The description.",
            output: output ?? null,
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
              app.agents.scheduleTaskChanged({ task, reason: "created" }).pipe(Effect.orDie),
            ),
            Effect.orDie,
          ),
      editTask: (change) =>
        repository.update({ id: taskId, ...change, actor: { type: "person" } }).pipe(
          // A person acts later than the run's start, never in the same millisecond.
          Effect.updateService(Clock.Clock, (clock) => {
            const later = () => clock.currentTimeMillisUnsafe() + 1_000;
            return Object.assign(Object.create(clock) as typeof clock, {
              currentTimeMillisUnsafe: later,
              currentTimeMillis: Effect.sync(later),
            });
          }),
          Effect.orDie,
          Effect.asVoid,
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
      yield* createTask();
      yield* Queue.offer(computer.launchAnswers, started);
      const claimed = yield* taskWhen((task) => task.status === "In Progress");
      const run = Option.getOrThrow(
        yield* repository.findActiveAgentRunForTaskAgent({
          taskId,
          agentId: TaskAgentId.make("dev"),
        }),
      );
      assert.strictEqual(claimed.assigneeAgentRunId, run.id);
      assert.strictEqual(run.remoteEnvironmentId, box);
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
      yield* Queue.offer(computer.looks, Effect.succeed(working()));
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
      assert.strictEqual(review?.remoteEnvironmentId, null);
      assert.strictEqual(computer.launches.length, 1);
    }),
  ),
);

it.live("a start the linked computer refuses fails the task with the reason", () =>
  withComputer(({ computer, repository, createTask, taskWhen, runs }) =>
    Effect.gen(function* () {
      yield* repository.upsertAgent(worker("dev"));
      yield* Queue.offer(computer.launchAnswers, Effect.fail(refusal));
      yield* createTask();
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
  "a computer that is away never ends the run: each loss is told once, also across a restart here",
  () =>
    withComputer(
      ({ computer, repository, createTask, taskWhen, runs, restart, history }) =>
        Effect.gen(function* () {
          yield* repository.upsertAgent(worker("dev"));
          for (let attempt = 0; attempt < 7; attempt += 1)
            yield* Queue.offer(computer.launchAnswers, Effect.fail(away));
          yield* Queue.offer(computer.launchAnswers, started);
          yield* createTask();
          yield* taskWhen((task) => task.status === "In Progress");
          computer.replies = [
            { turnId: turn, text: block({ status: "To Verify", summary: "Done." }) },
          ];
          const missedTwice = yield* Deferred.make<void>();
          const miss = Effect.fail(away);
          yield* Queue.offerAll(computer.looks, [
            miss,
            miss,
            Deferred.succeed(missedTwice, undefined).pipe(Effect.andThen(Effect.never)),
          ]);
          yield* Deferred.await(missedTwice);
          yield* restart;
          yield* Queue.offerAll(computer.looks, [miss, miss, Effect.succeed(ended())]);
          const done = yield* taskWhen(settled);
          assert.strictEqual(done.status, "To Verify");
          assert.strictEqual(done.output, "Done.");
          const lost = "task.agent-contact-lost";
          const back = "task.agent-contact-restored";
          assert.deepStrictEqual(
            (yield* history).filter((kind) => kind.startsWith("task.agent")),
            [lost, back, "task.agent-started", lost, back, "task.agent-result"],
          );
          assert.deepStrictEqual(
            (yield* runs).map(({ status }) => status),
            ["completed"],
          );
        }),
      { remoteLostMs: 0 },
    ),
);

it.live("a computer that is away for too long fails the run, which is stopped there later", () =>
  withComputer(
    ({ computer, repository, createTask, taskWhen, runs, history, restart }) =>
      Effect.gen(function* () {
        yield* repository.upsertAgent(worker("dev"));
        yield* Queue.offer(computer.launchAnswers, started);
        yield* createTask();
        yield* taskWhen((task) => task.status === "In Progress");
        computer.reachable = false;
        yield* Queue.offer(computer.looks, Effect.fail(away));
        const { output } = yield* taskWhen((task) => task.status === "Failed");
        assert.include(output, "Box couldn't be reached for 24 hours");
        yield* Queue.take(computer.missedStops);
        yield* restart;
        assert.strictEqual((yield* runs)[0]?.remoteStop, "unreachable");
        computer.reachable = true;
        assert.strictEqual(yield* Queue.take(computer.stops), threadThere);
        yield* repository.changes.pipe(
          Stream.mapEffect(() => runs),
          Stream.filter(([run]) => run?.remoteStop === null),
          Stream.runHead,
        );
        assert.deepStrictEqual(
          (yield* history).filter((kind) => kind.startsWith("task.agent-stop")),
          ["task.agent-stop-pending", "task.agent-stopped-there"],
        );
      }),
    { remoteGiveUpMs: 0 },
  ),
);

it.live("a run that waits there for an approval or an answer shows it here", () =>
  withComputer(({ computer, repository, createTask, runs, history }) =>
    Effect.gen(function* () {
      const runWhen = (waitingFor: TaskAgentRun["remoteWaitingFor"]) =>
        repository.changes.pipe(
          Stream.mapEffect(() => runs),
          Stream.filter(([run]) => run?.remoteWaitingFor === waitingFor),
          Stream.runHead,
        );
      yield* repository.upsertAgent(worker("dev"));
      yield* Queue.offer(computer.launchAnswers, started);
      yield* createTask();
      const approval = Effect.succeed(working("approval"));
      yield* Queue.offerAll(computer.looks, [approval, approval]);
      yield* runWhen("approval");
      yield* Queue.offer(computer.looks, Effect.succeed(working()));
      yield* runWhen(null);
      const question = RuntimeRequestId.make("question-1");
      yield* Queue.offer(computer.looks, Effect.succeed(working("answer", [question])));
      yield* runWhen("answer");
      yield* Effect.yieldNow;
      yield* Queue.offer(computer.looks, Effect.succeed(working()));
      yield* runWhen(null);
      assert.strictEqual(
        (yield* history).filter((kind) => kind === "task.agent-waiting").length,
        2,
      );
    }),
  ),
);

it.live("a message reaches the run there, and continues it once it ended", () =>
  withComputer(({ computer, repository, createTask, taskWhen, messageRun, runs }) =>
    Effect.gen(function* () {
      yield* repository.upsertAgent(worker("dev"));
      yield* Queue.offer(computer.launchAnswers, started);
      yield* createTask();
      yield* taskWhen((task) => task.status === "In Progress");
      const [run] = yield* runs;
      const look = yield* Deferred.make<RemoteRunState>();
      const looking = yield* Deferred.make<void>();
      yield* Queue.offer(
        computer.looks,
        Deferred.succeed(looking, undefined).pipe(Effect.andThen(Deferred.await(look))),
      );
      yield* Deferred.await(looking);

      computer.reachable = false;
      const missed = yield* messageRun(run!.id, "Hello?");
      assert.include(missed.ok ? "" : missed.error, "Box can't be reached right now");
      computer.reachable = true;
      assert.include(yield* messageRun(run!.id, "Also add a test."), {
        ok: true,
        continued: false,
      });
      assert.deepStrictEqual(computer.sent, ["Also add a test."]);

      // The turn that ended meanwhile is not the one that answers the message.
      computer.replies = [{ turnId: turn, text: block({ status: "In Review", output: "Old." }) }];
      yield* Deferred.succeed(look, ended());
      const answered = RunId.make("turn-2");
      yield* Queue.offer(
        computer.looks,
        Effect.sync(() => {
          computer.replies = [
            { turnId: answered, text: block({ status: "In Review", output: "With a test." }) },
          ];
          return { ...ended(), turnId: answered } as RemoteRunState;
        }),
      );
      assert.strictEqual((yield* taskWhen(settled)).output, "With a test.");

      const next = yield* messageRun(run!.id, "Now the docs.");
      assert.include(next, { ok: true, continued: true });
      const continued = yield* taskWhen((task) => task.status === "In Progress");
      assert.strictEqual(continued.assigneeAgentRunId, next.ok ? next.run.id : null);
      assert.include(computer.sent.at(-1), "Now the docs.");
      assert.include(computer.sent.at(-1), "With a test.");
      computer.replies = [
        { turnId: turn, text: block({ status: "In Review", output: "With docs." }) },
      ];
      yield* Queue.offer(computer.looks, Effect.succeed(ended()));
      assert.strictEqual((yield* taskWhen(settled)).output, "With docs.");
      assert.strictEqual(computer.launches.length, 1);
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
      yield* createTask();
      assert.strictEqual((yield* taskWhen((task) => task.output !== null)).status, "Needs You");
    }),
  ),
);

it.live("a report never loses text that is already in the task", () =>
  Effect.forEach(
    [
      {
        name: "raw line breaks inside the output",
        change: null,
        text: '~~~task_agent_result\n{"status":"In Review","output":"# Done\n\n- one\t\\"two\\""}\n~~~',
        status: "In Review",
        output: '# Done\n\n- one\t"two"',
      },
      {
        name: "no output",
        change: null,
        text: block({ blocked: true, summary: "No network." }),
        status: "blocked",
        output: "Round 1.\n\nNo network.",
      },
      {
        name: "output changed during the run",
        change: { output: "Round 1.\n\nD1: B" },
        text: block({ status: "In Review", output: "Round 2." }),
        status: "In Review",
        output: "Round 1.\n\nD1: B\n\nRound 2.",
      },
      {
        name: "status changed during the run",
        change: { status: "Done" },
        text: block({ status: "In Review", output: "Round 2." }),
        status: "Done",
        output: "Round 2.",
      },
      {
        name: "status changed during the run, and the report can't be read",
        change: { status: "Done" },
        text: '~~~task_agent_result\n{"status":"In Review","output":"a "quoted" word"}\n~~~',
        status: "Done",
        output: null,
      },
    ],
    ({ name, change, text, status, output }) =>
      withComputer(({ computer, repository, createTask, editTask, taskWhen }) =>
        Effect.gen(function* () {
          yield* repository.upsertAgent(worker("dev"));
          yield* Queue.offer(computer.launchAnswers, started);
          yield* createTask("Round 1.");
          yield* taskWhen((task) => task.status === "In Progress");
          if (change !== null) yield* editTask(change);
          computer.replies = [{ turnId: turn, text }];
          yield* Queue.offerAll(computer.looks, [Effect.succeed(ended()), Effect.succeed(ended())]);
          const done = yield* taskWhen(settled);
          assert.deepStrictEqual(
            { name, status: done.status, output: output === null ? null : done.output },
            { name, status, output },
          );
          if (output === null) {
            assert.include(done.output, "Round 1.");
            assert.include(done.output, "didn't report a result that could be read");
            return;
          }
          const { events } = yield* repository.events({ taskId, limit: 50 });
          if (change !== null)
            assert.include(events.find(({ kind }) => kind === "task.agent-result")?.payload, {
              status: "In Review",
            });
        }),
      ),
  ),
);

it.live("a run that failed there, or ended without a result, fails here", () =>
  Effect.forEach(
    [
      {
        look: ended("failed"),
        failure: "Usage limit reached.",
        lastMessage: "I stopped.",
        expected: "Usage limit reached.",
      },
      {
        look: ended(),
        failure: null,
        lastMessage: "I stopped.",
        expected: "didn't report a result",
      },
      {
        look: ended(),
        failure: null,
        lastMessage: '~~~task_agent_result\n{"status":"In Review","output":"a "quoted" word"}\n~~~',
        expected: "didn't report a result",
      },
    ],
    ({ look, failure, lastMessage, expected }) =>
      withComputer(({ computer, repository, createTask, taskWhen }) =>
        Effect.gen(function* () {
          yield* repository.upsertAgent(worker("dev"));
          computer.failure = failure;
          computer.replies = [{ turnId: turn, text: lastMessage }];
          yield* Queue.offer(computer.launchAnswers, started);
          yield* Queue.offerAll(computer.looks, [Effect.succeed(look), Effect.succeed(look)]);
          yield* createTask();
          const { output } = yield* taskWhen((task) => task.status === "Failed");
          assert.include(output, expected);
          if (failure === null) assert.include(output, lastMessage);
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
        yield* createTask();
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

it.live("a run ended here while its computer is away is stopped there once it answers", () =>
  Effect.forEach(["stop", "disable", "archive"] as const, (by) =>
    withComputer(
      ({
        computer,
        repository,
        saveAgent,
        archiveTask,
        stopRun,
        createTask,
        taskWhen,
        runs,
        history,
      }) =>
        Effect.gen(function* () {
          yield* repository.upsertAgent(worker("dev"));
          yield* Queue.offer(computer.launchAnswers, started);
          yield* createTask();
          yield* taskWhen(({ status }) => status === "In Progress");
          const [run] = yield* runs;
          computer.reachable = false;
          if (by === "stop")
            assert.include(yield* stopRun(run!.id), {
              status: "stopped",
              remoteStop: "unreachable",
            });
          else if (by === "disable") yield* saveAgent(worker("dev", { enabled: false }));
          else yield* archiveTask;
          yield* Queue.take(computer.missedStops);
          yield* Queue.take(computer.missedStops);
          assert.strictEqual((yield* runs)[0]?.status, "stopped");
          assert.strictEqual(
            (yield* history).filter((kind) => kind === "task.agent-stop-pending").length,
            1,
          );
          computer.reachable = true;
          assert.strictEqual(yield* Queue.take(computer.stops), threadThere);
        }),
    ),
  ),
);

it.live("a stop the linked computer refuses for good is never told as done", () =>
  Effect.forEach([true, false], (wasAway) =>
    withComputer(({ computer, repository, stopRun, createTask, runs, history }) =>
      Effect.gen(function* () {
        yield* repository.upsertAgent(worker("dev"));
        yield* createTask();
        yield* Queue.take(computer.asked);
        const [run] = yield* runs;
        computer.unconfirmed = refusal;
        computer.reachable = !wasAway;
        yield* stopRun(run!.id);
        if (wasAway) {
          yield* Queue.take(computer.missedStops);
          computer.reachable = true;
        }
        yield* repository.changes.pipe(
          Stream.mapEffect(() => runs),
          Stream.filter(([stopped]) => stopped?.remoteStop === null),
          Stream.runHead,
        );
        assert.deepStrictEqual(
          (yield* history).filter((kind) => kind.startsWith("task.agent-stop")),
          [
            "task.agent-stopped",
            ...(wasAway ? ["task.agent-stop-pending"] : []),
            "task.agent-stop-failed",
          ],
        );
      }),
    ),
  ),
);

it.live("a message to a computer that hangs does not hold up a stop", () =>
  withComputer(({ computer, repository, stopRun, messageRun, createTask, taskWhen, runs }) =>
    Effect.gen(function* () {
      yield* repository.upsertAgent(worker("dev"));
      yield* Queue.offer(computer.launchAnswers, started);
      yield* createTask();
      yield* taskWhen((task) => task.status === "In Progress");
      const [run] = yield* runs;
      computer.hangs = true;
      yield* Effect.forkScoped(messageRun(run!.id, "Hello?"));
      yield* Queue.take(computer.chatReads);
      assert.strictEqual((yield* stopRun(run!.id)).status, "stopped");
    }).pipe(Effect.scoped),
  ),
);

it.live("a run whose chat there is gone is started over, not messaged", () =>
  withComputer(({ computer, repository, createTask, taskWhen }) =>
    Effect.gen(function* () {
      yield* repository.upsertAgent(worker("dev"));
      yield* Queue.offer(computer.launchAnswers, started);
      yield* Queue.offer(computer.looks, Effect.fail(refusal));
      yield* createTask();
      const { output } = yield* taskWhen((task) => task.status === "Failed");
      assert.include(output, "Lost dev's run on the linked computer");
      assert.include(output, "To retry, move the task back to a status its worker starts on.");
      assert.notInclude(output, "send it a message");
    }),
  ),
);

it.live("a start confirmed while the run is ending here is stopped there", () =>
  withComputer(({ computer, repository, createTask, runs }) =>
    Effect.gen(function* () {
      yield* repository.upsertAgent(worker("dev"));
      yield* createTask();
      yield* Queue.take(computer.asked);
      const [run] = yield* runs;
      yield* repository.claimAgentRunFinalization({
        id: run!.id,
        finalizingStatus: "finalizing:stopped",
      });
      yield* Queue.offer(computer.launchAnswers, started);
      assert.strictEqual(yield* Queue.take(computer.stops), threadThere);
      const task = Option.getOrThrow(yield* repository.getById({ id: taskId }));
      assert.strictEqual(task.status, "To Do");
    }),
  ),
);
