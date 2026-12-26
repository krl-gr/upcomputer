import * as NodeCrypto from "@effect/platform-node/NodeCrypto";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { describe, expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Path from "effect/Path";

import * as OpenCodeRuntime from "./OpenCodeRuntime.ts";
import * as OpenCodeServerLedger from "./OpenCodeServerLedger.ts";

describe("resolveOpenCodeServerPassword", () => {
  it("does not send an inherited local password to an external server", () => {
    expect(
      OpenCodeRuntime.resolveOpenCodeServerPassword(
        { external: true, environment: { OPENCODE_SERVER_PASSWORD: "local-secret" } },
        { OPENCODE_SERVER_PASSWORD: "inherited-secret" },
      ),
    ).toBeUndefined();
  });
});

describe("classifyStartupExit", () => {
  it.each([
    ["SQLiteError: database is locked (SQLITE_BUSY)", "databaseLocked"],
    [
      "Error: Unexpected error\n\nFailed query: \n        CREATE TABLE `workspace` (\n          `id` text PRIMARY KEY\n        );\n\nparams: \n",
      "databaseLocked",
    ],
    ["Failed query: select * from `session`\nparams: ", undefined],
    ["Invalid configuration", undefined],
    // UpComputer: recorded from OpenCode 1.19.3 on Windows.
    ["Error: Config file at C:\\u\\opencode.json is not valid JSON(C)", "config_invalid"],
    ["Error: Database is not empty and has no session table", "data_unusable"],
    ["SQLiteError: file is not a database", "data_unusable"],
    ["EEXIST: file already exists, mkdir 'C:\\u\\opencode'", "folder_unusable"],
  ])("classifies %j", (stderr, reason) => {
    expect(OpenCodeRuntime.classifyStartupExit(stderr)).toBe(reason);
  });
});

const testRuntimeLayer = OpenCodeRuntime.layer.pipe(
  Layer.provide(
    Layer.succeed(
      OpenCodeServerLedger.OpenCodeServerLedger,
      OpenCodeServerLedger.OpenCodeServerLedger.of({
        track: () => Effect.succeed(Effect.void),
      }),
    ),
  ),
);

// UpComputer: a killed process has no exit code, so it read as "unknown", or as a slow start.
describe("an OpenCode the system kills while it starts", () => {
  it.effect.each(["--version", "serve"] as const)("reports %s as exited", (command) =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const directory = yield* fs.makeTempDirectoryScoped({ prefix: "t3-opencode-killed-" });
      const binaryPath = path.join(directory, "opencode");
      yield* fs.writeFileString(binaryPath, "#!/bin/sh\nkill -9 $$\n");
      yield* fs.chmod(binaryPath, 0o755);

      const runtime = yield* OpenCodeRuntime.OpenCodeRuntime;
      const error = yield* command === "serve"
        ? Effect.flip(
            runtime.startOpenCodeServerProcess({
              binaryPath,
              directory,
              port: 4096,
              environment: {},
            }),
          )
        : Effect.flip(runtime.runOpenCodeCommand({ binaryPath, args: [command], environment: {} }));

      expect(error.reason).toBe("exited");
    }).pipe(
      Effect.provide(
        testRuntimeLayer.pipe(
          Layer.provideMerge(Layer.mergeAll(NodeServices.layer, NodeCrypto.layer)),
        ),
      ),
    ),
  );
});

describe("startOpenCodeServerProcess", () => {
  it.effect("gives a server started without a configured password a generated one", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const tempDir = yield* fs.makeTempDirectoryScoped({ prefix: "t3-opencode-password-" });
      const binaryPath = path.join(tempDir, "opencode");
      const receivedPath = path.join(tempDir, "received");
      yield* fs.writeFileString(
        binaryPath,
        [
          "#!/bin/sh",
          `printf %s "$OPENCODE_SERVER_PASSWORD" > "${receivedPath}"`,
          'echo "opencode server listening on http://127.0.0.1:4096"',
          "",
        ].join("\n"),
      );
      yield* fs.chmod(binaryPath, 0o755);

      const server = yield* OpenCodeRuntime.OpenCodeRuntime.pipe(
        Effect.flatMap((runtime) =>
          runtime.startOpenCodeServerProcess({
            binaryPath,
            directory: tempDir,
            port: 4096,
            environment: { PATH: process.env.PATH, OPENCODE_SERVER_PASSWORD: "" },
            verify: () => Effect.succeed("1.0.0"),
          }),
        ),
        Effect.provide(testRuntimeLayer),
      );

      expect(server.serverPassword).toMatch(/^[\w-]{43}$/);
      expect(yield* fs.readFileString(receivedPath)).toBe(server.serverPassword);
    }).pipe(Effect.provide(Layer.mergeAll(NodeServices.layer, NodeCrypto.layer))),
  );
});
