import { assert, it } from "@effect/vitest";
import {
  EnvironmentId,
  ProjectId,
  RunId,
  RuntimeRequestId,
  ThreadId,
} from "@t3tools/contracts/baseSchemas";
import { OrchestratorMcpFailure } from "@t3tools/contracts/orchestratorMcp";
import { ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import { TaskAgentRunId } from "@t3tools/tasks-contracts/v1";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as TestClock from "effect/testing/TestClock";

import {
  PeerForwarding,
  PeerLinks,
  ProjectStoreV2,
  ProviderRegistry,
  RepositoryIdentityResolver,
  ServerEnvironment,
} from "../../../../apps/server/src/extensionApi.ts";
import * as RemoteTaskAgentRuns from "./RemoteTaskAgentRuns.ts";

const box = EnvironmentId.make("environment-box");
const claude = ProviderInstanceId.make("claude-work");
const repository = "github.com/acme/app";
const target = {
  runId: TaskAgentRunId.make("run-1"),
  environmentId: box,
  threadId: ThreadId.make("thread-there"),
};

interface Call {
  readonly tool: string;
  readonly access: string | undefined;
  readonly modes: string | undefined;
  readonly params: Record<string, unknown>;
}

interface Box {
  readonly linked?: boolean;
  /** Why the link to it does not work, as the link itself knows it. */
  readonly linkProblem?: "expired" | "unknown_link";
  /** The Git remote of the project here; null for a folder without one. */
  readonly remote?: string | null;
  readonly projects?: ReadonlyArray<{ readonly title: string; readonly key?: string }>;
  readonly providers?: ReadonlyArray<Record<string, unknown>>;
  readonly launchFailure?: OrchestratorMcpFailure;
  readonly wait?: Effect.Effect<Record<string, unknown>, OrchestratorMcpFailure>;
  readonly read?: (input: Record<string, unknown>) => Record<string, unknown>;
}

const ready = {
  providerInstanceId: claude,
  driverKind: "claudeAgent",
  displayName: "Claude",
  canRunChildTask: true,
  constraints: [],
};

const withBox = <A, E>(
  options: Box,
  use: (
    remote: RemoteTaskAgentRuns.RemoteTaskAgentRuns["Service"],
    calls: ReadonlyArray<Call>,
  ) => Effect.Effect<A, E>,
) => {
  const calls: Call[] = [];
  const forwarding = {
    call: (
      scope: { client?: { access: string; narrowedTo?: { runtimeMode: string } } },
      tool: { name: string },
      _environmentId: string,
      params: Record<string, unknown>,
    ) => {
      calls.push({
        tool: tool.name,
        access: scope.client?.access,
        modes: scope.client?.narrowedTo?.runtimeMode,
        params,
      });
      if (tool.name === "t3_project_list")
        return Effect.succeed({
          projects: (options.projects ?? [{ title: "app", key: repository }]).map(
            ({ title, key }, index) => ({
              id: `project-there-${index + 1}`,
              title,
              repositoryIdentity: key === undefined ? null : { canonicalKey: key },
            }),
          ),
          nextCursor: null,
        });
      if (tool.name === "orchestrator_capabilities")
        return Effect.succeed({ providers: options.providers ?? [ready] });
      return options.launchFailure === undefined
        ? Effect.succeed({ threadId: target.threadId })
        : Effect.fail(options.launchFailure);
    },
    waitForThread: () => options.wait ?? Effect.never,
    readThread: (_scope: unknown, _environmentId: string, input: Record<string, unknown>) =>
      Effect.succeed({
        thread: { pendingRequestCount: 0 },
        recentRuns: [],
        items: [],
        ...options.read?.(input),
      }),
  };
  const remoteKey = options.remote === undefined ? repository : options.remote;
  return Effect.gen(function* () {
    return yield* use(yield* RemoteTaskAgentRuns.RemoteTaskAgentRuns, calls);
  }).pipe(
    Effect.provide(
      RemoteTaskAgentRuns.layer.pipe(
        Layer.provide(
          Layer.mergeAll(
            Layer.succeed(PeerForwarding.PeerForwarding, forwarding as never),
            Layer.succeed(PeerLinks.PeerLinks, {
              get: () =>
                Effect.succeed(
                  options.linked === false ? Option.none() : Option.some({ label: "Box" }),
                ),
              resolve: () =>
                options.linkProblem === undefined
                  ? Effect.succeed({})
                  : Effect.fail({ reason: options.linkProblem }),
            } as never),
            Layer.succeed(ProviderRegistry, {
              getProviders: Effect.succeed([
                { instanceId: claude, driver: "claudeAgent", displayName: "Claude" },
              ]),
            } as never),
            Layer.succeed(ProjectStoreV2, {
              getShell: () => Effect.succeedSome({ title: "app", workspaceRoot: "/home/user/app" }),
            } as never),
            Layer.succeed(RepositoryIdentityResolver, {
              resolve: () =>
                Effect.succeed(remoteKey === null ? null : { canonicalKey: remoteKey }),
            } as never),
            Layer.succeed(ServerEnvironment, {
              getEnvironmentId: Effect.succeed(EnvironmentId.make("environment-home")),
            } as never),
          ),
        ),
      ),
    ),
  );
};

const launch = (
  remote: RemoteTaskAgentRuns.RemoteTaskAgentRuns["Service"],
  message = "Do the work.",
) =>
  remote.launch({
    runId: target.runId,
    environmentId: box,
    projectId: ProjectId.make("project-here"),
    title: "Dev: Fix it",
    modelSelection: { instanceId: claude, model: "claude-haiku-5-5" },
    modes: { runtimeMode: "auto-accept-edits", interactionMode: "default" },
    message,
    sending: Effect.void,
  });

it.effect("a run starts in the matching project with the worker's model and modes", () =>
  withBox(
    {
      projects: [
        { title: "other", key: "github.com/acme/other" },
        { title: "renamed", key: repository },
      ],
    },
    (remote, calls) =>
      Effect.gen(function* () {
        assert.strictEqual(yield* launch(remote), target.threadId);
        const started = calls.find(({ tool }) => tool === "t3_thread_launch");
        assert.strictEqual(started?.access, "full-access");
        assert.strictEqual(started?.modes, "auto-accept-edits");
        assert.deepInclude(started?.params, {
          projectId: "project-there-2",
          modelSelection: { instanceId: claude, model: "claude-haiku-5-5" },
          runtimeMode: "auto-accept-edits",
          interactionMode: "default",
          workspaceStrategy: { type: "root" },
        });
      }),
  ),
);

it.effect("a folder of several repositories matches the project there with its name", () =>
  withBox(
    { remote: null, projects: [{ title: "app", key: repository }, { title: "app" }] },
    (remote, calls) =>
      Effect.gen(function* () {
        yield* launch(remote);
        assert.strictEqual(calls.at(-1)?.params.projectId, "project-there-2");
      }),
  ),
);

const signedOut = { ...ready, canRunChildTask: false, constraints: ["It's signed out."] };
const refusals: ReadonlyArray<{
  readonly name: string;
  readonly there: Box;
  readonly expected: RegExp;
  readonly message?: string;
}> = [
  { name: "the computer is not linked", there: { linked: false }, expected: /no longer linked/ },
  {
    name: "no project there matches",
    there: { projects: [] },
    expected: /Box has no project with this repository/,
  },
  {
    name: "several projects there match",
    there: {
      projects: [
        { title: "a", key: repository },
        { title: "b", key: repository },
      ],
    },
    expected: /several projects that match "app": a, b/,
  },
  {
    name: "the provider is signed out there",
    there: { providers: [signedOut] },
    expected: /Claude can't run on Box: It's signed out/,
  },
  {
    name: "the provider is not there",
    there: { providers: [] },
    expected: /Box doesn't have the provider/,
  },
  {
    name: "the model is missing there",
    there: {
      launchFailure: new OrchestratorMcpFailure({
        code: "model_unavailable",
        message: "Claude has no model claude-haiku-5-5.",
      }),
    },
    expected: /has no model/,
  },
  {
    name: "the link's access is too low",
    there: {
      launchFailure: new OrchestratorMcpFailure({
        code: "runtime_mode_escalation_denied",
        message: "Box was linked with approval-required access.",
      }),
    },
    expected: /linked with approval-required access/,
  },
  {
    name: "the message is too long",
    there: {},
    expected: /too long to send to Box/,
    message: "x".repeat(120_001),
  },
];
it.effect.each(refusals)("a start is refused for good when $name", ({ there, expected, message }) =>
  withBox(there, (remote) =>
    Effect.gen(function* () {
      const error = yield* Effect.flip(launch(remote, message));
      assert.match(error.message, expected);
      assert.isTrue(error.final);
    }),
  ),
);

const away = new OrchestratorMcpFailure({
  code: "orchestration_error",
  message: "Box did not answer.",
});

const denied = new OrchestratorMcpFailure({ code: "capability_denied", message: "Refused." });
const gone = new OrchestratorMcpFailure({ code: "thread_not_found", message: "Not found." });
it.effect.each([
  { name: "a computer that does not answer", failure: away, final: false },
  { name: "an expired link", failure: denied, linkProblem: "expired", final: false },
  { name: "a link revoked there", failure: denied, final: true },
  { name: "a link removed here", failure: denied, linkProblem: "unknown_link", final: true },
  { name: "a chat that is gone", failure: gone, final: true },
] as const)("$name ends a run for good: $final", ({ failure, final, ...link }) =>
  withBox({ wait: Effect.fail(failure), ...link }, (remote) =>
    Effect.gen(function* () {
      assert.strictEqual((yield* Effect.flip(remote.wait(target, []))).final, final);
    }),
  ),
);

it.effect.each([
  { name: "an expired link keeps it owed", linkProblem: "expired", final: false },
  { name: "a link revoked there ends it", final: true },
] as const)("a stop of a start that was never confirmed: $name", ({ final, ...link }) =>
  withBox({ launchFailure: denied, ...link }, (remote) =>
    Effect.gen(function* () {
      const error = yield* Effect.flip(
        remote.unconfirmedChat({
          runId: target.runId,
          environmentId: box,
          projectId: ProjectId.make("project-here"),
          modelSelection: { instanceId: claude, model: "claude-haiku-5-5" },
        }),
      );
      assert.strictEqual(error.final, final);
    }),
  ),
);

it.effect("a computer that falls asleep during a call counts as away", () =>
  withBox({}, (remote) =>
    Effect.gen(function* () {
      const waiting = yield* Effect.forkChild(Effect.flip(remote.wait(target, [])));
      yield* TestClock.adjust("1 minute");
      assert.include(yield* Fiber.join(waiting), { final: false, answered: false });
    }),
  ),
);

const question = RuntimeRequestId.make("question-1");
it.effect.each([
  { name: "nothing", pending: 0, waited: {}, known: [], expected: null },
  { name: "an approval", pending: 1, waited: {}, known: [], expected: "approval" },
  {
    name: "a new question",
    pending: 1,
    waited: { timedOut: false, pendingQuestionRequestIds: [question] },
    known: [],
    expected: "answer",
  },
  {
    name: "a question already seen",
    pending: 1,
    waited: {},
    known: [question],
    expected: "answer",
  },
] as const)("a working chat there waits for $name", ({ pending, waited, known, expected }) =>
  withBox(
    {
      wait: Effect.succeed({ runId: "turn-1", status: "running", timedOut: true, ...waited }),
      read: () => ({ thread: { pendingRequestCount: pending } }),
    },
    (remote) =>
      Effect.gen(function* () {
        assert.include(yield* remote.wait(target, known), {
          type: "working",
          waitingFor: expected,
        });
      }),
  ),
);

it.effect("the transcript pages back from the newest item, oldest first", () =>
  withBox(
    {
      read: ({ beforePosition, limit }) => {
        const end = (beforePosition as number | undefined) ?? 250;
        const start = Math.max(0, end - (limit as number));
        return {
          recentRuns: [{ status: "failed" }],
          items: Array.from({ length: end - start }, (_, index) => ({ position: start + index })),
          earlierPosition: start === 0 ? null : start,
        };
      },
    },
    (remote) =>
      Effect.gen(function* () {
        const { items, olderItemsOmitted, failed } = yield* remote.transcript(target, {
          limit: 150,
          messagesOnly: false,
        });
        assert.deepStrictEqual(
          items.map(({ position }) => position),
          Array.from({ length: 150 }, (_, index) => 100 + index),
        );
        assert.isTrue(olderItemsOmitted);
        assert.isTrue(failed);
      }),
  ),
);

it.effect("the final answer is the run that settled the delegated work, read whole", () =>
  withBox(
    {
      wait: Effect.succeed({
        threadId: target.threadId,
        runId: "turn-1",
        status: "completed",
        timedOut: false,
        resultRun: { runId: "turn-2", status: "completed" },
      }),
      read: ({ textOffset }) =>
        textOffset === undefined
          ? {
              items: [
                {
                  type: "user_message",
                  itemId: "a",
                  runId: "turn-1",
                  text: "Task",
                  textTruncated: false,
                },
                {
                  type: "assistant_message",
                  itemId: "b",
                  runId: "turn-1",
                  text: "Waiting.",
                  textTruncated: false,
                },
                {
                  type: "assistant_message",
                  itemId: "c",
                  runId: "turn-2",
                  text: "Do",
                  textTruncated: true,
                  nextTextOffset: 2,
                },
              ],
            }
          : { items: [{ itemId: "c", text: "ne.", textTruncated: false }] },
    },
    (remote) =>
      Effect.gen(function* () {
        assert.deepStrictEqual(yield* remote.wait(target, []), {
          type: "ended",
          turnId: RunId.make("turn-2"),
          status: "completed",
        });
        assert.deepStrictEqual(yield* remote.replies(target), [
          { turnId: RunId.make("turn-2"), text: "Done." },
          { turnId: RunId.make("turn-1"), text: "Waiting." },
        ]);
      }),
  ),
);

const report = { type: "assistant_message", runId: "turn-1", text: "Old report." };
const fromHere = { type: "user_message", creationSource: "mcp", text: "Which file?" };
const answer = { type: "assistant_message", text: "I changed a.ts." };
it.effect.each([
  {
    name: "a message that started a new turn",
    items: [report, { ...fromHere, runId: "turn-2" }, { ...answer, runId: "turn-2" }],
    expected: ["I changed a.ts."],
  },
  {
    name: "a message that joined the working turn",
    items: [report, { ...fromHere, runId: "turn-1" }, { ...answer, runId: "turn-1" }],
    expected: ["I changed a.ts."],
  },
  {
    name: "a message without an answer yet",
    items: [report, { ...fromHere, runId: "turn-2" }],
    expected: [],
  },
  {
    name: "a message the working turn ended without reading",
    items: [report, { ...fromHere, runId: "turn-1" }],
    expected: ["Old report."],
  },
  {
    name: "a wake by delegated work, which is no message from here",
    items: [
      report,
      { ...fromHere, creationSource: "server", runId: "turn-2" },
      { ...answer, runId: "turn-2" },
    ],
    expected: ["I changed a.ts.", "Old report."],
  },
  {
    name: "a message by an agent there",
    items: [
      report,
      { ...fromHere, senderThreadId: "thread-other", runId: "turn-2" },
      { ...answer, runId: "turn-2" },
    ],
    expected: ["I changed a.ts.", "Old report."],
  },
])("replies after $name", ({ items, expected }) =>
  withBox(
    {
      read: () => ({
        items: items.map((item, position) => ({ ...item, position, textTruncated: false })),
      }),
    },
    (remote) =>
      Effect.gen(function* () {
        const replies = yield* remote.replies(target);
        assert.deepStrictEqual(
          replies.map(({ text }) => text),
          expected,
        );
      }),
  ),
);
