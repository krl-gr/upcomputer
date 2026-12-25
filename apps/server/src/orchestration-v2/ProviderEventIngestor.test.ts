import * as NodeCrypto from "@effect/platform-node/NodeCrypto";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, describe, it } from "@effect/vitest";
import {
  MessageId,
  NodeId,
  PlanId,
  ProjectId,
  ProviderSessionId,
  RunId,
  ThreadId,
  TurnItemId,
} from "@t3tools/contracts/baseSchemas";
import type { ModelSelection } from "@t3tools/contracts/modelSelection";
import {
  OrchestrationV2DomainEventJson,
  type OrchestrationV2ConversationMessage,
  type OrchestrationV2ExecutionNode,
  type OrchestrationV2PlanArtifact,
  type OrchestrationV2TurnItem,
  type OrchestrationV2AppThread,
  type OrchestrationV2DomainEvent,
} from "@t3tools/contracts/orchestrationV2";
import { ProviderDriverKind, ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import * as IdAllocator from "@t3tools/provider-core/server/IdAllocator";
import { makeProviderFailure } from "@t3tools/provider-core/server/failure";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import * as SqlClient from "effect/sql/SqlClient";
import * as TestClock from "effect/testing/TestClock";

import { makeTestAnalytics } from "../../testkit/AnalyticsFixtures.ts";
import * as ServerConfig from "../config.ts";
import * as SqlitePersistence from "../persistence/Sqlite.ts";
import * as ProviderInstanceRegistry from "../provider/ProviderInstanceRegistry.ts";
import * as ProviderRegistry from "../provider/ProviderRegistry.ts";
import * as AnalyticsService from "../telemetry/AnalyticsService.ts";
import { OwnToolCounts } from "../telemetry/OwnToolCounts.ts";
import * as ProviderUsageAnalytics from "../telemetry/ProviderUsageAnalytics.ts";
import * as GitVcsDriver from "../vcs/GitVcsDriver.ts";
import * as EventSink from "./EventSink.ts";
import * as EventStore from "./EventStore.ts";
import * as ProjectionStore from "./ProjectionStore.ts";
import * as ProviderEventIngestor from "./ProviderEventIngestor.ts";
import * as ThreadCommandExecutor from "./ThreadCommandExecutor.ts";

const threadId = ThreadId.make("thread:ingest-plan");
const instanceId = ProviderInstanceId.make("acp");
const originRunId = RunId.make("run:ingest-plan:origin");
const laterRunId = RunId.make("run:ingest-plan:later");

const plan: OrchestrationV2PlanArtifact = {
  id: PlanId.make("plan:ingest-plan"),
  threadId,
  runId: originRunId,
  nodeId: NodeId.make("node:ingest-plan"),
  status: "active",
  kind: "todo_list",
  steps: [{ id: "1", text: "Count to three", status: "running" }],
};

const layer = (() => {
  const database = SqlitePersistence.layerMemory;
  const stores = Layer.merge(
    EventStore.layer,
    ProjectionStore.layer.pipe(Layer.provide(NodeCrypto.layer)),
  ).pipe(Layer.provide(database));
  const git = GitVcsDriver.layer.pipe(
    Layer.provide(ServerConfig.layerTest(process.cwd(), { prefix: "ingest-plan-" })),
    Layer.provideMerge(Layer.mergeAll(NodeServices.layer, NodeCrypto.layer)),
  );
  return ProviderEventIngestor.layer.pipe(
    Layer.provideMerge(
      Layer.mergeAll(
        database,
        stores,
        EventSink.layer.pipe(Layer.provide(Layer.mergeAll(stores, database))),
        IdAllocator.layer,
        ThreadCommandExecutor.layer,
        ProviderInstanceRegistry.layerEmpty,
      ).pipe(Layer.provideMerge(git)),
    ),
  );
})();

const reportedBy = (runId: RunId) =>
  Effect.gen(function* () {
    const ingestor = yield* ProviderEventIngestor.ProviderEventIngestorV2;
    const [event] = yield* ingestor.normalize({
      providerSessionId: ProviderSessionId.make("provider-session:ingest-plan"),
      providerInstanceId: instanceId,
      threadId,
      runId,
      event: { type: "plan.updated", driver: ProviderDriverKind.make("acp"), plan },
    });
    assert(event?.type === "plan.updated" && event.payload.kind === "todo_list");
    assert.equal(event.payload.runId, originRunId);
    return event.payload.reportedByRunId;
  });

const createThread = Effect.gen(function* () {
  const now = yield* DateTime.now;
  const idAllocator = yield* IdAllocator.IdAllocatorV2;
  const eventSink = yield* EventSink.EventSinkV2;
  yield* eventSink.write({
    events: [
      {
        id: yield* idAllocator.allocate.event({ threadId }),
        type: "thread.created",
        threadId,
        occurredAt: now,
        payload: {
          createdBy: "user",
          creationSource: "web",
          id: threadId,
          projectId: ProjectId.make("project:ingest-plan"),
          title: "Plan",
          providerInstanceId: instanceId,
          modelSelection: { instanceId, model: "test" },
          runtimeMode: "full-access",
          interactionMode: "default",
          branch: null,
          worktreePath: null,
          branchPullRequest: null,
          activeOrderKey: null,
          activeProviderThreadId: null,
          lineage: { parentThreadId: null, relationshipToParent: null, rootThreadId: threadId },
          forkedFrom: null,
          createdAt: now,
          updatedAt: now,
          archivedAt: null,
          settledOverride: null,
          settledAt: null,
          lastVisitedAt: null,
          deletedAt: null,
        },
      },
    ],
  });
});

describe("ProviderEventIngestor plan updates", () => {
  it.effect("records the run that reported each todo list update", () =>
    Effect.gen(function* () {
      yield* createThread;
      assert.equal(yield* reportedBy(laterRunId), laterRunId);
      assert.equal(yield* reportedBy(originRunId), originRunId);
    }).pipe(Effect.provide(layer)),
  );
});

const modelSelection = {
  instanceId: ProviderInstanceId.make("codex"),
  model: "gpt-5.4",
} satisfies ModelSelection;
const CODEX_DRIVER = ProviderDriverKind.make("codex");

function threadCreatedEvent(
  now: DateTime.Utc,
): Effect.Effect<
  OrchestrationV2DomainEvent,
  IdAllocator.IdAllocatorV2Error,
  IdAllocator.IdAllocatorV2
> {
  return Effect.gen(function* () {
    const idAllocator = yield* IdAllocator.IdAllocatorV2;
    const projectId = yield* idAllocator.allocate.project({
      fixtureName: "provider-event-ingestor",
    });
    const threadId = yield* idAllocator.allocate.thread({
      fixtureName: "provider-event-ingestor",
      projectId,
    });
    const providerThreadId = idAllocator.derive.providerThread({
      driver: CODEX_DRIVER,
      nativeThreadId: "native-thread",
    });
    const thread: OrchestrationV2AppThread = {
      createdBy: "user",
      creationSource: "web",
      id: threadId,
      projectId,
      title: "Provider event ingestor",
      providerInstanceId: modelSelection.instanceId,
      modelSelection: modelSelection,
      runtimeMode: "full-access",
      interactionMode: "default",
      branch: null,
      worktreePath: null,
      branchPullRequest: null,
      activeOrderKey: null,
      activeProviderThreadId: providerThreadId,
      lineage: {
        parentThreadId: null,
        relationshipToParent: null,
        rootThreadId: threadId,
      },
      forkedFrom: null,
      createdAt: now,
      updatedAt: now,
      archivedAt: null,
      settledOverride: null,
      settledAt: null,
      lastVisitedAt: null,
      deletedAt: null,
    };

    return {
      id: yield* idAllocator.allocate.event({ threadId }),
      type: "thread.created",
      threadId,
      occurredAt: now,
      payload: thread,
    };
  });
}

const unfinishedTurnHarness = (recorded: Array<Readonly<Record<string, unknown>>>) =>
  Effect.gen(function* () {
    const now = yield* DateTime.now;
    const eventSink = yield* EventSink.EventSinkV2;
    const ingestor = yield* ProviderEventIngestor.ProviderEventIngestorV2;
    const idAllocator = yield* IdAllocator.IdAllocatorV2;
    const threadEvent = yield* threadCreatedEvent(now);
    yield* eventSink.write({ events: [threadEvent] });
    const providerSessionId = yield* idAllocator.allocate.providerSession({
      providerInstanceId: modelSelection.instanceId,
      threadId: threadEvent.threadId,
    });
    const providerThreadId = idAllocator.derive.providerThread({
      driver: CODEX_DRIVER,
      nativeThreadId: "unfinished-thread",
    });
    const base = {
      providerSessionId,
      providerInstanceId: modelSelection.instanceId,
      threadId: threadEvent.threadId,
    };
    const turnId = (name: string) =>
      idAllocator.derive.providerTurn({ driver: CODEX_DRIVER, nativeTurnId: name });
    // Each turn of one provider thread has its own ordinal.
    let nextOrdinal = 1;
    const turnUpdated = (name: string, status: "failed" | "interrupted") =>
      ingestor.ingestNormalized({
        ...base,
        event: {
          type: "provider_turn.updated",
          driver: CODEX_DRIVER,
          providerTurn: {
            id: turnId(name),
            providerThreadId,
            nodeId: NodeId.make(`node:${name}`),
            runAttemptId: null,
            nativeTurnRef: null,
            ordinal: nextOrdinal++,
            status,
            startedAt: now,
            completedAt: now,
          },
        },
      });
    const failed = (name: string, ordinal: number) =>
      ingestor.ingestNormalized({
        ...base,
        event: {
          type: "turn.terminal",
          driver: CODEX_DRIVER,
          providerThreadId,
          providerTurnId: turnId(name),
          runOrdinal: 1,
          failureItemOrdinal: ordinal,
          status: "failed",
          failure: makeProviderFailure({
            message: "You've hit your usage limit.",
            class: "usage_limit",
            retryable: false,
          }),
          threadDisposition: "reusable",
        },
      });
    const interrupted = (name: string) =>
      ingestor.ingestNormalized({
        ...base,
        event: {
          type: "turn.terminal",
          driver: CODEX_DRIVER,
          providerThreadId,
          providerTurnId: turnId(name),
          runOrdinal: 1,
          status: "interrupted",
          failure: null,
          threadDisposition: "reusable",
        },
      });
    return { turnUpdated, failed, interrupted, recorded };
  });

const layerRecordingAnalytics = (recorded: Array<Readonly<Record<string, unknown>>>) =>
  Layer.succeed(ProviderUsageAnalytics.ProviderTurnAnalytics, {
    runStarted: () => Effect.void,
    turnCompleted: (report) =>
      Effect.sync(() => {
        recorded.push(
          ProviderUsageAnalytics.providerTurnProperties(report, (_driver, model) => model),
        );
      }),
    runSettled: () => Effect.void,
  });

it.effect("reports why a failed or interrupted turn ended, in either event order", () => {
  const recorded: Array<Readonly<Record<string, unknown>>> = [];
  return Effect.gen(function* () {
    const turns = yield* unfinishedTurnHarness(recorded);

    yield* turns.turnUpdated("failed-turn", "failed");
    assert.isEmpty(recorded);
    yield* turns.failed("failed-turn", 201);
    // The terminal can also come first, as when a run ends before the turn update.
    yield* turns.interrupted("interrupted-turn");
    yield* turns.turnUpdated("interrupted-turn", "interrupted");

    assert.deepEqual(
      recorded.map(({ terminalStatus, failureClass, retryable }) => ({
        terminalStatus,
        failureClass,
        retryable,
      })),
      [
        { terminalStatus: "failed", failureClass: "usage_limit", retryable: false },
        { terminalStatus: "interrupted", failureClass: "interrupted", retryable: true },
      ],
    );
    // Failure text never leaves the server.
    assert.isFalse(JSON.stringify(recorded).includes("usage limit."));
  }).pipe(Effect.provide(layer.pipe(Layer.provide(layerRecordingAnalytics(recorded)))));
});

it.effect("still reports a failed turn whose terminal never arrives", () => {
  const recorded: Array<Readonly<Record<string, unknown>>> = [];
  return Effect.gen(function* () {
    const turns = yield* unfinishedTurnHarness(recorded);

    yield* turns.turnUpdated("orphan-turn", "failed");
    assert.isEmpty(recorded);
    yield* TestClock.adjust("30 seconds");

    assert.lengthOf(recorded, 1);
    assert.equal(recorded[0]?.terminalStatus, "failed");
    assert.notProperty(recorded[0], "failureClass");
  }).pipe(Effect.provide(layer.pipe(Layer.provide(layerRecordingAnalytics(recorded)))));
});

it.effect("times a turn's first model output and claims the first completed turn", () => {
  const events: Array<{ readonly event: string; readonly properties: unknown }> = [];
  const layerAnalyticsService = Layer.succeed(
    AnalyticsService.AnalyticsService,
    makeTestAnalytics(
      (event, properties) =>
        Effect.sync(() => {
          events.push({ event, properties });
          return true;
        }),
      {
        recordMilestone: (event, properties) =>
          Effect.sync(() => void events.push({ event, properties })),
      },
    ),
  );
  return Effect.gen(function* () {
    const now = yield* DateTime.now;
    const eventSink = yield* EventSink.EventSinkV2;
    const ingestor = yield* ProviderEventIngestor.ProviderEventIngestorV2;
    const idAllocator = yield* IdAllocator.IdAllocatorV2;
    const threadEvent = yield* threadCreatedEvent(now);
    yield* eventSink.write({ events: [threadEvent] });
    const providerSessionId = yield* idAllocator.allocate.providerSession({
      providerInstanceId: modelSelection.instanceId,
      threadId: threadEvent.threadId,
    });
    const providerThreadId = idAllocator.derive.providerThread({
      driver: CODEX_DRIVER,
      nativeThreadId: "ttft-thread",
    });
    const providerTurnId = idAllocator.derive.providerTurn({
      driver: CODEX_DRIVER,
      nativeTurnId: "ttft-turn",
    });
    const at = (ms: number) => DateTime.makeUnsafe(DateTime.toEpochMillis(now) + ms);
    const base = {
      providerSessionId,
      providerInstanceId: modelSelection.instanceId,
      threadId: threadEvent.threadId,
    };
    const providerTurn = {
      id: providerTurnId,
      providerThreadId,
      nodeId: NodeId.make("node:ttft-turn"),
      runAttemptId: null,
      nativeTurnRef: null,
      ordinal: 1,
      status: "running" as const,
      startedAt: now,
      completedAt: null,
    };
    const item = (ordinal: number, startedAtMs: number) =>
      ({
        id: TurnItemId.make(`item:ttft:${ordinal}`),
        threadId: threadEvent.threadId,
        runId: null,
        nodeId: providerTurn.nodeId,
        providerThreadId,
        providerTurnId,
        nativeItemRef: null,
        parentItemId: null,
        ordinal,
        status: "running",
        title: null,
        startedAt: at(startedAtMs),
        completedAt: null,
        updatedAt: at(startedAtMs),
        type: "assistant_message",
        messageId: MessageId.make(`message:ttft:${ordinal}`),
        text: "Hello",
        streaming: true,
      }) satisfies OrchestrationV2TurnItem;
    yield* ingestor.ingestNormalized({
      ...base,
      event: { type: "provider_turn.updated", driver: CODEX_DRIVER, providerTurn },
    });
    yield* ingestor.ingestNormalized({
      ...base,
      event: { type: "turn_item.updated", driver: CODEX_DRIVER, turnItem: item(1, 850) },
    });
    (yield* OwnToolCounts).succeeded(threadEvent.threadId, "task_create");
    // A later item, or the same one streaming on, does not move the first output.
    yield* ingestor.ingestNormalized({
      ...base,
      event: { type: "turn_item.updated", driver: CODEX_DRIVER, turnItem: item(2, 1_500) },
    });
    yield* ingestor.ingestNormalized({
      ...base,
      event: {
        type: "provider_turn.updated",
        driver: CODEX_DRIVER,
        providerTurn: { ...providerTurn, status: "completed", completedAt: at(2_000) },
      },
    });

    assert.deepEqual(
      events.map(({ event }) => event),
      ["provider.turn.completed", "app.first_turn_completed"],
    );
    assert.include(events[0]?.properties as object, { ttftMs: 850, durationMs: 2_000 });
    assert.deepNestedInclude(events[0]?.properties, { toolSuccessCounts: { task_create: 1 } });
    assert.isUndefined((yield* OwnToolCounts).take(threadEvent.threadId));
    assert.deepEqual(events[1]?.properties, { provider: CODEX_DRIVER });
  }).pipe(
    Effect.provide(
      layer.pipe(
        Layer.provide(
          ProviderUsageAnalytics.layer.pipe(
            Layer.provide(Layer.mergeAll(layerAnalyticsService, ProviderRegistry.layerEmpty)),
          ),
        ),
      ),
    ),
  );
});

describe("ProviderEventIngestor progress writes", () => {
  it.effect(
    "stores tool nodes, command items and messages exactly as the JSON event codec encodes them",
    () =>
      Effect.gen(function* () {
        yield* createThread;
        const ingestor = yield* ProviderEventIngestor.ProviderEventIngestorV2;
        const eventStore = yield* EventStore.EventStoreV2;
        const sql = yield* SqlClient.SqlClient;
        const driver = ProviderDriverKind.make("acp");
        const startedAt = DateTime.makeUnsafe("2026-03-01T10:00:00.123Z");
        const nativeItemRef = { driver, nativeId: "  call-1  ", strength: "strong" as const };
        const node: OrchestrationV2ExecutionNode = {
          id: NodeId.make("node:ingest-tool"),
          threadId,
          runId: null,
          parentNodeId: null,
          rootNodeId: NodeId.make("node:ingest-root"),
          kind: "tool_call",
          status: "running",
          countsForRun: true,
          providerThreadId: null,
          providerTurnId: null,
          nativeItemRef,
          runtimeRequestId: null,
          checkpointScopeId: null,
          startedAt,
          completedAt: null,
        };
        const item: OrchestrationV2TurnItem = {
          type: "command_execution",
          id: TurnItemId.make("item:ingest-tool"),
          threadId,
          runId: null,
          nodeId: node.id,
          providerThreadId: null,
          providerTurnId: null,
          nativeItemRef,
          parentItemId: null,
          ordinal: 4,
          status: "completed",
          title: null,
          toolSource: { key: " shell ", name: "Shell", kind: "integration" },
          input: "ls",
          output: "a\nb",
          exitCode: 0,
          startedAt,
          completedAt: DateTime.makeUnsafe("2026-03-01T10:00:01Z"),
          updatedAt: startedAt,
        };
        const message: OrchestrationV2ConversationMessage = {
          createdBy: "agent",
          creationSource: "provider",
          id: MessageId.make("message:ingest-tool"),
          threadId,
          runId: null,
          nodeId: node.id,
          role: "assistant",
          text: "  partial  ",
          attachments: [],
          streaming: true,
          createdAt: startedAt,
          updatedAt: startedAt,
        };
        // Its notification source encodes to a legacy shape, so it cannot be stringified as decoded.
        const notice: OrchestrationV2ConversationMessage = {
          ...message,
          id: MessageId.make("message:ingest-notice"),
          notification: { source: { kind: "subagent" }, outcome: "completed", summary: "Done" },
        };
        const extraNode = { ...node, extra: "dropped" };
        const ingest = (event: ProviderEventIngestor.ProviderEventIngestInput["event"]) =>
          ingestor.ingestNormalized({
            providerSessionId: ProviderSessionId.make("provider-session:ingest-tool"),
            providerInstanceId: instanceId,
            threadId,
            event,
          });
        const stored = [
          ...(yield* ingest({ type: "node.updated", driver, node: extraNode })),
          ...(yield* ingest({ type: "turn_item.updated", driver, turnItem: item })),
          ...(yield* ingest({ type: "message.updated", driver, message })),
          ...(yield* ingest({ type: "message.updated", driver, message: notice })),
        ];
        assert.deepEqual(yield* ingest({ type: "node.updated", driver, node: extraNode }), []);
        assert.equal(stored.length, 4);
        const encode = Schema.encodeEffect(OrchestrationV2DomainEventJson);
        for (const { event, sequence } of stored) {
          const [row] = yield* sql<{
            readonly event_type: string;
            readonly occurred_at: string;
            readonly payload_json: string;
          }>`SELECT event_type, occurred_at, payload_json FROM orchestration_events WHERE sequence = ${sequence}`;
          const encoded = yield* encode(event);
          assert.deepEqual(row, {
            event_type: encoded.type,
            occurred_at: encoded.occurredAt,
            payload_json: JSON.stringify(encoded.payload),
          });
        }
        const replayed = yield* eventStore
          .read({ threadId, afterSequence: stored[0]!.sequence - 1 })
          .pipe(Stream.runCollect);
        assert.deepEqual(replayed, stored);
      }).pipe(Effect.provide(layer)),
  );
});
