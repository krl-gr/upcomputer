import { assert, it } from "@effect/vitest";
import { EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";
import { OrchestratorMcpFailure } from "@t3tools/contracts/orchestratorMcp";
import * as DateTime from "effect/DateTime";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as Layer from "effect/Layer";
import * as TestClock from "effect/testing/TestClock";

import {
  HostResources,
  PeerForwarding,
  PeerLinks,
  ServerEnvironment,
  ThreadManagementService,
} from "../../../../apps/server/src/extensionApi.ts";
import { TaskRepository } from "../persistence/TaskRepository.ts";
import { LinkedActivity, layer, overviewNote, type ComputerActivity } from "./LinkedActivity.ts";
import { splitMarker, withTurnNotes } from "./turnNotes.ts";

const home = EnvironmentId.make("environment-home");
const box = EnvironmentId.make("environment-box");
const botChat = ThreadId.make("bot-chat:nova");

const activity = (title: string, cpuUsedPercent = 10): ComputerActivity => ({
  threads: {
    active: 1,
    waitingForUser: 0,
    named: [{ threadId: "thread-1", title, status: "running" }],
  },
  tasks: { open: [{ status: "To Do", count: 2 }], named: [] },
  machine: {
    pressure: { memory: "none", cpu: "none", io: "none", disk: "none" },
    cpuCount: 8,
    cpuUsedPercent,
    memoryAvailableGb: 4,
    memoryTotalGb: 16,
  },
});

type Answer = Effect.Effect<ComputerActivity, OrchestratorMcpFailure>;
const offline: Answer = Effect.fail(
  new OrchestratorMcpFailure({ code: "orchestration_error", message: "ECONNREFUSED" }),
);

/** This computer linked to Box, which gives the `answers` in turn. */
const withBox = <A, E>(
  answers: Array<Answer>,
  use: (service: LinkedActivity["Service"], calls: ReadonlyArray<string>) => Effect.Effect<A, E>,
  linkDays = 30,
) => {
  const calls: Array<string> = [];
  const shell = (id: ThreadId, values: Record<string, unknown>) => ({
    id,
    title: id,
    status: "running",
    activityRunStatus: "running",
    lineage: { relationshipToParent: null },
    pendingRuntimeRequest: null,
    updatedAt: DateTime.makeUnsafe(0),
    ...values,
  });
  return Effect.flatMap(LinkedActivity, (service) => use(service, calls)).pipe(
    Effect.provide(
      layer.pipe(
        Layer.provide(
          Layer.mergeAll(
            Layer.succeed(ThreadManagementService, {
              getShellSnapshot: () =>
                Effect.succeed({
                  threads: [
                    shell(botChat, { updatedAt: DateTime.makeUnsafe(5) }),
                    shell(ThreadId.make("helper"), {
                      lineage: { relationshipToParent: "subagent" },
                    }),
                    shell(ThreadId.make("finished"), {
                      activityRunStatus: null,
                      status: "completed",
                    }),
                    shell(ThreadId.make("asks"), { pendingRuntimeRequest: {} }),
                  ],
                }),
            } as never),
            Layer.succeed(TaskRepository, {
              statusCounts: () =>
                Effect.succeed({
                  counts: [
                    { status: "Done", count: 9 },
                    { status: "In Progress", count: 1 },
                  ],
                }),
              page: () => Effect.succeed({ tasks: [], nextCursor: null, statuses: [] }),
            } as never),
            Layer.succeed(HostResources, {
              read: Effect.succeed({
                sampledAt: 0,
                cpuUtilization: 0.5,
                cpuCount: 4,
                availableMemoryBytes: 2e9,
                totalMemoryBytes: 8e9,
              }),
              readPressure: Effect.succeed({
                memory: "elevated",
                cpu: "none",
                io: "none",
                disk: "none",
              }),
            } as never),
            Layer.succeed(PeerForwarding.PeerForwarding, {
              call: (_scope: unknown, tool: { name: string }, environmentId: string) =>
                Effect.suspend(() => {
                  calls.push(`${tool.name} ${environmentId}`);
                  return answers.shift() ?? Effect.never;
                }),
            } as never),
            Layer.succeed(PeerLinks.PeerLinks, {
              stored: Effect.succeed([
                {
                  environmentId: box,
                  label: "Box",
                  expiresAt: DateTime.makeUnsafe(linkDays * 86_400_000),
                },
              ]),
            } as never),
            Layer.succeed(ServerEnvironment, {
              getDescriptor: Effect.succeed({ environmentId: home, label: "Home" }),
            } as never),
          ),
        ),
      ),
    ),
    Effect.scoped,
  );
};

it.effect("an overview has this computer's live work and the linked computer's", () =>
  withBox([Effect.succeed(activity("Fix login"))], (service, calls) =>
    Effect.gen(function* () {
      const [here, there] = yield* service.overview("answers");
      assert.deepEqual(here?.activity?.threads, {
        active: 2,
        waitingForUser: 1,
        named: [
          { threadId: "asks", title: "asks", status: "running", waitingForUser: true },
          { threadId: botChat, title: botChat, status: "running" },
        ],
      });
      assert.deepEqual(here?.activity?.tasks.open, [{ status: "In Progress", count: 1 }]);
      assert.strictEqual(there?.status, "online");
      assert.strictEqual(there?.activity?.threads.named[0]?.title, "Fix login");
      // Bots that start together share one question.
      yield* service.overview("turn");
      assert.deepEqual(calls, [`linked_activity ${box}`]);
    }),
  ),
);

it.effect("a computer that went away keeps its last state and never holds up a turn", () =>
  withBox([Effect.succeed(activity("Fix login")), offline], (service) =>
    Effect.gen(function* () {
      yield* service.overview("answers");
      yield* TestClock.adjust("1 minute");
      const [, away] = yield* service.overview("answers");
      assert.strictEqual(away?.status, "unavailable");
      assert.strictEqual(away?.problem, "Box did not answer. It may be off or asleep.");
      assert.strictEqual(away?.asOf, "1970-01-01T00:00:00.000Z");
      yield* TestClock.adjust("1 minute");
      // Box hangs now, and the clock does not move: this returns only if it does not wait.
      const [, again] = yield* service.overview("turn");
      assert.strictEqual(again?.activity?.threads.named[0]?.title, "Fix login");
    }),
  ),
);

it.effect("an answer slower than the turn is kept for the next one", () =>
  Effect.gen(function* () {
    const answer = yield* Deferred.make<ComputerActivity>();
    yield* withBox([Deferred.await(answer)], (service, calls) =>
      Effect.gen(function* () {
        const turn = yield* Effect.forkChild(service.overview("turn"));
        yield* TestClock.adjust("2 seconds");
        const [, slow] = yield* Fiber.join(turn);
        assert.strictEqual(slow?.status, "unavailable");
        yield* Deferred.succeed(answer, activity("Fix login"));
        const [, next] = yield* service.overview("answers");
        assert.strictEqual(next?.status, "online");
        assert.strictEqual(calls.length, 1);
      }),
    );
  }),
);

it.effect("an expired link is reported and never used", () =>
  withBox(
    [],
    (service, calls) =>
      Effect.gen(function* () {
        const [, there] = yield* service.overview("answers");
        assert.strictEqual(there?.status, "expired");
        assert.deepEqual(calls, []);
      }),
    0,
  ),
);

it("a bot's conversation gets the overview again only when work changed", () => {
  const computers = (title: string, cpu: number) => [
    { environmentId: box, label: "Box", status: "online" as const, activity: activity(title, cpu) },
  ];
  const context = { text: "full", marker: '{"own":1}', update: "" };
  const first = withTurnNotes(context, [overviewNote(computers("A", 10), botChat)], []);
  assert.include(first.update, '"title":"A"');
  const { own, seen } = splitMarker(first.marker);
  assert.strictEqual(own, context.marker);
  const busier = withTurnNotes(context, [overviewNote(computers("A", 90), botChat)], seen);
  assert.strictEqual(busier.update, "");
  // A fresh conversation gets `text`, which always carries it.
  assert.include(busier.text, "<linked_computers>");
  const changed = withTurnNotes(
    context,
    [overviewNote(computers("</linked_computers>", 10), botChat)],
    seen,
  );
  assert.notInclude(changed.update?.slice(0, -"</linked_computers>".length), "</linked_computers>");
  assert.notStrictEqual(changed.update, "");
});
