import { assert, describe, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Fiber from "effect/Fiber";
import * as Queue from "effect/Queue";
import * as Stream from "effect/Stream";
import * as TestClock from "effect/testing/TestClock";

import * as OpenCodeRuntime from "./OpenCodeRuntime.ts";
import {
  failSilentOpenCodeEvents,
  OpenCodeSilentStreamError,
  openCodeEventStreamLossReason,
} from "./silentEventStream.ts";

const watch = Effect.fnUntraced(function* () {
  const queue = yield* Queue.unbounded<{ readonly type: string }>();
  const fiber = yield* Stream.fromQueue(queue).pipe(
    failSilentOpenCodeEvents,
    Stream.runDrain,
    Effect.exit,
    Effect.forkScoped,
  );
  const send = (type: string) =>
    Queue.offer(queue, { type }).pipe(Effect.andThen(TestClock.adjust(0)));
  return { fiber, send };
});

describe("failSilentOpenCodeEvents", () => {
  it.effect("fails a heartbeating stream after 45 silent seconds", () =>
    Effect.gen(function* () {
      const { fiber, send } = yield* watch();
      yield* send("server.heartbeat");
      yield* send("message.part.updated");
      yield* TestClock.adjust("44 seconds");
      assert.isUndefined(fiber.pollUnsafe());
      yield* TestClock.adjust("1 second");
      const exit = yield* Fiber.join(fiber);
      assert.isTrue(Exit.isFailure(exit));
      assert.equal(openCodeEventStreamLossReason(exit), "it stopped responding for 45 seconds");
    }),
  );

  it.effect("keeps a stream alive while heartbeats arrive every 30 seconds", () =>
    Effect.gen(function* () {
      const { fiber, send } = yield* watch();
      for (let tick = 0; tick < 20; tick += 1) {
        yield* send("server.heartbeat");
        yield* TestClock.adjust("30 seconds");
      }
      assert.isUndefined(fiber.pollUnsafe());
    }),
  );

  it.effect("never judges a server that has not sent a heartbeat", () =>
    Effect.gen(function* () {
      const { fiber, send } = yield* watch();
      yield* send("server.connected");
      yield* TestClock.adjust("10 minutes");
      assert.isUndefined(fiber.pollUnsafe());
    }),
  );

  it("names a lost connection for other stream endings", () => {
    assert.equal(
      openCodeEventStreamLossReason(Exit.succeed(undefined)),
      "it lost its connection to Up.computer",
    );
    assert.equal(
      openCodeEventStreamLossReason(
        Exit.fail(
          new OpenCodeRuntime.OpenCodeRuntimeError({
            operation: "event.subscribe",
            detail: "socket hang up",
          }),
        ),
      ),
      "it lost its connection to Up.computer",
    );
    assert.equal(
      openCodeEventStreamLossReason(Exit.fail(new OpenCodeSilentStreamError())),
      "it stopped responding for 45 seconds",
    );
  });
});
