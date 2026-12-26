import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import {
  setProjectUserInstructions,
  setUserInstructions,
  USER_INSTRUCTIONS_HEADING,
} from "@t3tools/provider-core/server/userInstructions";

import {
  materializePiT3McpExtension,
  piUserInstructionsPath,
  writePiUserInstructions,
} from "./mcpInjection.ts";

it.effect("writes each session its project's user instructions, and nothing once cleared", () =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const cacheDir = yield* fs.makeTempDirectoryScoped({ prefix: "t3-pi-instructions-" });
    const extensionPath = yield* materializePiT3McpExtension(cacheDir);
    const fileA = piUserInstructionsPath(extensionPath, "session:a");
    const fileB = piUserInstructionsPath(extensionPath, "session:b");
    const write = Effect.all([
      writePiUserInstructions(fileA, "project-a"),
      writePiUserInstructions(fileB, "project-b"),
    ]);
    setUserInstructions("Be brief.");
    setProjectUserInstructions("project-a", "Use pnpm.");
    yield* write;
    // Two sessions in different projects never read each other's text.
    assert.equal(
      yield* fs.readFileString(fileA),
      `# ${USER_INSTRUCTIONS_HEADING}\n\nBe brief.\n\nFor this project:\n\nUse pnpm.`,
    );
    assert.equal(yield* fs.readFileString(fileB), `# ${USER_INSTRUCTIONS_HEADING}\n\nBe brief.`);
    setUserInstructions("  ");
    setProjectUserInstructions("project-a", "");
    yield* write;
    assert.equal(yield* fs.readFileString(fileA), "");
    // Only the extension and the two files: no temporary file is left behind.
    assert.equal((yield* fs.readDirectory(cacheDir)).length, 3);
  }).pipe(
    Effect.ensuring(
      Effect.sync(() => {
        setUserInstructions("");
        setProjectUserInstructions("project-a", "");
      }),
    ),
    Effect.scoped,
    Effect.provide(NodeServices.layer),
  ),
);
