import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, describe, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Path from "effect/Path";

import {
  makeOpenCodeConfigDependencies,
  managedOpenCodeV1Version,
  openCodeDependenciesSatisfied,
  withLockedDependencies,
  withOpenCodePlugin,
} from "./OpenCodeConfigDependencies.ts";

describe("OpenCode config dependencies", () => {
  it("prepares only for the app-managed 1.x binary", () => {
    assert.equal(
      managedOpenCodeV1Version("/h/.upcomputer/tools/opencode/1.19.3/opencode"),
      "1.19.3",
    );
    assert.equal(
      managedOpenCodeV1Version("C:\\h\\tools\\opencode\\1.19.3\\opencode.exe"),
      "1.19.3",
    );
    assert.isNull(managedOpenCodeV1Version("/h/.upcomputer/tools/opencode/2.5.1/opencode"));
    assert.isNull(managedOpenCodeV1Version("/opt/homebrew/bin/opencode"));
  });

  it("records a user's plugin dependencies so OpenCode's own check passes", () => {
    const packageJson = withOpenCodePlugin(
      { dependencies: { "opencode-wakatime": "1.0.0" }, devDependencies: { zod: "4.0.0" } },
      "1.19.3",
    );
    const brokenLock = { lockfileVersion: 3, packages: { "": {}, "node_modules/zod": {} } };
    assert.isFalse(
      openCodeDependenciesSatisfied({
        nodeModulesExists: true,
        packageJson,
        packageLock: brokenLock,
      }),
    );
    const packageLock = withLockedDependencies(brokenLock, packageJson);
    assert.deepEqual(packageLock["packages"], {
      "": {
        dependencies: { "opencode-wakatime": "1.0.0", "@opencode-ai/plugin": "1.19.3" },
        devDependencies: { zod: "4.0.0" },
      },
      "node_modules/zod": {},
    });
    assert.isTrue(
      openCodeDependenciesSatisfied({ nodeModulesExists: true, packageJson, packageLock }),
    );
    assert.isFalse(
      openCodeDependenciesSatisfied({ nodeModulesExists: false, packageJson, packageLock }),
    );
  });

  it.effect("installs once with the binary's Bun, and does not retry a failed install", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const home = yield* fs.makeTempDirectoryScoped({ prefix: "t3-opencode-config-deps-" });
      const configDir = path.join(home, ".config", "opencode");
      const calls: Array<{ args: ReadonlyArray<string>; bunBeBun: string | undefined }> = [];
      let exitCode = 1;
      const makePrepare = Effect.gen(function* () {
        const configDependencies = yield* makeOpenCodeConfigDependencies((input) =>
          Effect.gen(function* () {
            calls.push({ args: input.args, bunBeBun: input.environment?.BUN_BE_BUN });
            assert.equal(input.cwd, configDir);
            yield* fs.writeFileString(path.join(configDir, "bun.lock"), "{}");
            if (exitCode === 0) yield* fs.makeDirectory(path.join(configDir, "node_modules"));
            return { stdout: "", stderr: "offline", code: exitCode };
          }).pipe(Effect.orDie),
        );
        return () =>
          configDependencies.prepare({
            binaryPath: path.join(home, ".upcomputer", "tools", "opencode", "1.19.3", "opencode"),
            environment: { HOME: home },
          });
      });

      const failingServer = yield* makePrepare;
      yield* failingServer();
      assert.lengthOf(calls, 1);
      assert.isFalse(yield* fs.exists(path.join(configDir, "package-lock.json")));
      assert.isFalse(yield* fs.exists(path.join(configDir, "bun.lock")));
      yield* failingServer();
      assert.lengthOf(calls, 1, "a failed install is not retried by the same server");

      exitCode = 0;
      const prepare = yield* makePrepare;
      yield* prepare();
      assert.deepEqual(calls[1], {
        args: ["install", "--no-save", "--ignore-scripts", "--no-progress"],
        bunBeBun: "1",
      });
      const lock = JSON.parse(yield* fs.readFileString(path.join(configDir, "package-lock.json")));
      assert.deepEqual(lock.packages[""].dependencies, { "@opencode-ai/plugin": "1.19.3" });
      assert.isFalse(yield* fs.exists(path.join(configDir, "bun.lock")));

      yield* (yield* makePrepare)();
      assert.lengthOf(calls, 2, "a satisfied directory is not installed again");
    }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
  );
});
