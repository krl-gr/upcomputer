import { assert, it } from "@effect/vitest";
import { RunId, ThreadId, TurnItemId } from "@t3tools/contracts/baseSchemas";
import type { OrchestrationV2TurnItem } from "@t3tools/contracts/orchestrationV2";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as SqlClient from "effect/sql/SqlClient";

import * as SqlitePersistence from "../persistence/Sqlite.ts";
import * as TurnItemPositionStore from "./TurnItemPositionStore.ts";

const layerTest = TurnItemPositionStore.layer.pipe(
  Layer.provideMerge(SqlitePersistence.layerMemory),
);

it.effect("reuses an item's position across reservations before it is saved", () =>
  Effect.gen(function* () {
    const positions = yield* TurnItemPositionStore.TurnItemPositionStoreV2;
    const input = {
      threadId: ThreadId.make("thread:position-reuse"),
      turnItemId: TurnItemId.make("item:streaming"),
      runId: null,
    };
    const first = yield* positions.allocate(input);
    assert.equal(first, 1);

    const next = yield* positions.allocate({
      ...input,
      turnItemId: TurnItemId.make("item:next"),
    });
    assert.equal(next, first + 1);
    assert.equal(yield* positions.allocate(input), first);
    assert.equal(
      yield* positions.allocate({
        ...input,
        runId: RunId.make("run:moved"),
        runOrdinal: 2,
      }),
      2_000_001,
    );
    assert.equal(
      yield* positions.allocate({ ...input, threadId: ThreadId.make("thread:other") }),
      1,
    );
  }).pipe(Effect.provide(layerTest)),
);

it.effect("does not reuse a rolled-back first slot claimed by another item", () =>
  Effect.gen(function* () {
    const positions = yield* TurnItemPositionStore.TurnItemPositionStoreV2;
    const input = {
      threadId: ThreadId.make("thread:rollback"),
      turnItemId: TurnItemId.make("item:retry"),
      runId: null,
      placement: "run_start" as const,
    };
    const undo: Array<() => void> = [];
    assert.equal(
      yield* positions
        .allocate(input)
        .pipe(Effect.provideService(TurnItemPositionStore.Undo, undo)),
      0,
    );
    const claim = yield* positions.prepare(input);
    for (const revert of undo.reverse()) revert();
    assert.equal(
      yield* positions.allocate({ ...input, turnItemId: TurnItemId.make("item:other") }),
      0,
    );
    assert.equal(claim(), 1);
  }).pipe(Effect.provide(Layer.fresh(layerTest))),
);

it.effect(
  "positions a run-less notification after the thread's latest run and keeps its slot",
  () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const positions = yield* TurnItemPositionStore.TurnItemPositionStoreV2;
      const threadId = ThreadId.make("thread:after-latest-run");
      const now = yield* DateTime.now;
      const nowIso = DateTime.formatIso(now);

      const insertRun = (runId: string, ordinal: number, status = "completed") =>
        sql`INSERT INTO orchestration_v2_projection_runs (
        run_id, thread_id, ordinal, provider, status, requested_at, payload_json
      ) VALUES (
        ${runId}, ${threadId}, ${ordinal}, 'codex', ${status}, ${nowIso}, '{}'
      )`;

      yield* insertRun("run:1", 1);
      yield* insertRun("run:2", 2);

      const runReply = yield* positions.allocate({
        threadId,
        turnItemId: TurnItemId.make("item:run-2-reply"),
        runId: RunId.make("run:2"),
      });
      assert.equal(runReply, 2_000_001);

      const notificationItem: OrchestrationV2TurnItem = {
        id: TurnItemId.make("item:recorded-notification"),
        threadId,
        runId: null,
        nodeId: null,
        providerThreadId: null,
        providerTurnId: null,
        nativeItemRef: null,
        parentItemId: null,
        ordinal: 0,
        status: "completed",
        title: null,
        startedAt: now,
        completedAt: now,
        updatedAt: now,
        type: "notification",
        source: { kind: "task_agent_run", tasks: [] },
        outcome: "completed",
        summary: "1 task done",
      };

      const normalized = yield* positions.normalize(notificationItem);
      assert.isAbove(normalized.ordinal, runReply);
      assert.isAtLeast(normalized.ordinal, 2_000_002);

      // Other run-less items still land ahead of run 1 as imported history.
      const imported = yield* positions.allocate({
        threadId,
        turnItemId: TurnItemId.make("item:imported"),
        runId: null,
      });
      assert.isBelow(imported, 1_000_000);

      // Once persisted, a subsequent run does not move the notification out of its slot.
      yield* sql`INSERT INTO orchestration_v2_projection_turn_items (
      turn_item_id, thread_id, ordinal, type, status, updated_at, payload_json
    ) VALUES (
      ${normalized.id}, ${threadId}, ${normalized.ordinal}, 'notification', 'completed', ${nowIso}, '{}'
    )`;
      positions.persisted(normalized);
      yield* insertRun("run:3", 3);

      const renormalized = yield* positions.normalize(notificationItem);
      assert.equal(renormalized.ordinal, normalized.ordinal);

      // A thread with no runs falls back to band 0.
      const emptyThread = ThreadId.make("thread:after-latest-run-empty");
      assert.equal(
        yield* positions.allocate({
          threadId: emptyThread,
          turnItemId: TurnItemId.make("item:first-notif"),
          runId: null,
          afterLatestRun: true,
        }),
        1,
      );
    }).pipe(Effect.provide(Layer.fresh(layerTest))),
);
