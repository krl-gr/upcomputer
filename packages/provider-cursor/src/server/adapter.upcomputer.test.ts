import { assert, it } from "@effect/vitest";
import { ProjectId } from "@t3tools/contracts/baseSchemas";
import { setProjectUserInstructions } from "@t3tools/provider-core/server/userInstructions";
import * as Effect from "effect/Effect";

import { CURSOR_TEST_LAYER, openCursorHarness } from "./fakeCursorRunner.ts";

it.effect("sends the thread's project its own All chats instructions", () =>
  Effect.gen(function* () {
    const projectId = ProjectId.make("project-cursor-instructions");
    setProjectUserInstructions(projectId, "Use pnpm.");
    yield* Effect.addFinalizer(() => Effect.sync(() => setProjectUserInstructions(projectId, "")));
    const { harness, thread } = yield* openCursorHarness({ runtimePolicy: { projectId } });
    yield* thread.turn("Hello", { runtimePolicy: { projectId } });
    // The fake replies with the prompt it was sent.
    assert.include(harness.assistantText(), "For this project:\n\nUse pnpm.");
  }).pipe(Effect.scoped, Effect.provide(CURSOR_TEST_LAYER)),
);
