import { assert, it } from "@effect/vitest";
import { EnvironmentId, ProjectId, RunId, ThreadId } from "@t3tools/contracts/baseSchemas";
import { OrchestratorMcpFailure } from "@t3tools/contracts/orchestratorMcp";
import { ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import { TaskAgentRunId } from "@t3tools/tasks-contracts/v1";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";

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
      Effect.succeed(options.read?.(input) ?? { items: [] }),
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

it.effect("a computer that does not answer is worth asking again; a revoked link is not", () =>
  Effect.gen(function* () {
    const failing = (failure: OrchestratorMcpFailure) =>
      withBox({ wait: Effect.fail(failure) }, (remote) => Effect.flip(remote.wait(target, [])));
    assert.isFalse((yield* failing(away)).final);
    assert.isTrue(
      (yield* failing(
        new OrchestratorMcpFailure({ code: "capability_denied", message: "Revoked." }),
      )).final,
    );
  }),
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
