import { assert, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import * as ThreadViewers from "./ThreadViewers.ts";

it.effect("counts a thread as viewed only while one of its viewers' scopes is open", () =>
  Effect.gen(function* () {
    const viewers = yield* ThreadViewers.ThreadViewers;
    const seen: Array<boolean> = [];
    const probe = Effect.sync(() => seen.push(viewers.isViewed("a")));
    yield* Effect.scoped(
      Effect.gen(function* () {
        yield* viewers.view("a");
        yield* Effect.scoped(viewers.view("a").pipe(Effect.andThen(probe)));
        yield* probe;
      }),
    );
    assert.deepStrictEqual(seen, [true, true]);
    assert.isFalse(viewers.isViewed("a"));
    assert.isFalse(viewers.isViewed("b"));
  }).pipe(Effect.provide(ThreadViewers.layer)),
);
