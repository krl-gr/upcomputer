import * as NodeServices from "@effect/platform-node/NodeServices";
import { expect, it } from "@effect/vitest";
import * as HostProcess from "@t3tools/shared/HostProcess";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Option from "effect/Option";
import * as Path from "effect/Path";
import * as Sink from "effect/Sink";
import * as Stream from "effect/Stream";
import * as ChildProcessSpawner from "effect/process/ChildProcessSpawner";

import { runningLauncherVersion, runServicePreflight } from "./servicePreflight.ts";
import { SERVICE_LAUNCHER_PROTOCOL } from "./serviceProtocol.ts";

// Upstream's threshold is a T3 Code release, which every Up.computer release sorts before.
it.each([
  ["0.0.39", "blocked"],
  ["0.0.43-nightly.20261217.789", "blocked"],
  ["0.0.43", "blocked"],
  ["0.0.44-nightly.20261220.793", "ready"],
  ["0.0.44-nightly.20261223.798", "ready"],
  ["0.0.44", "ready"],
  ["0.0.45-nightly.20261224.800", "ready"],
] as const)("an app update under a running %s launcher is %s", (version, status) => {
  const result = runServicePreflight({
    databasePath: "/missing/statev2.sqlite",
    launcherProtocol: SERVICE_LAUNCHER_PROTOCOL,
    trial: { cacheBytes: 0, updateCommand: "up update --yes", runningLauncherVersion: version },
    version: "0.0.45",
  });
  expect(result.status).toBe(status);
});

const processOutput = (stdout: string) => {
  const output = new TextEncoder().encode(stdout);
  return ChildProcessSpawner.makeHandle({
    pid: ChildProcessSpawner.ProcessId(1),
    exitCode: Effect.succeed(ChildProcessSpawner.ExitCode(0)),
    exitStatus: Effect.succeed({ _tag: "Exited", code: ChildProcessSpawner.ExitCode(0) }),
    isRunning: Effect.succeed(false),
    kill: () => Effect.void,
    unref: Effect.succeed(Effect.void),
    stdin: Sink.drain,
    stdout: Stream.make(output),
    stderr: Stream.empty,
    all: Stream.make(output),
    getInputFd: () => Sink.drain,
    getOutputFd: () => Stream.empty,
  });
};

it.layer(NodeServices.layer)("the running launcher on macOS (Up.computer)", (it) => {
  it.effect.each([
    ["up v0.0.45-nightly.20261224.800\n", "0.0.45-nightly.20261224.800"],
    ["t3 v0.0.44\n", "0.0.44"],
  ] as const)("reads %j from the launcher copy", ([printed, expected]) =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const home = yield* fs.makeTempDirectoryScoped({ prefix: "up-launcher-" });
      const launcher = path.join(home, "runtime", "launcher", "t3");
      yield* fs.makeDirectory(path.dirname(launcher), { recursive: true });
      yield* fs.writeFileString(launcher, "");
      const ino = Option.getOrThrow((yield* fs.stat(launcher)).ino);

      const answer = (command: string, args: ReadonlyArray<string>) => {
        if (command === launcher) return printed;
        if (command.endsWith("/lsof")) return `p42\nftxt\ni${ino}\nn${launcher}\n`;
        if (args.includes("ppid=")) return "42\n";
        return args.at(-1) === "42" ? `${launcher} __service-launcher\n` : `${launcher} serve\n`;
      };
      const spawner = ChildProcessSpawner.make((command) =>
        Effect.sync(() => {
          if (command._tag !== "StandardCommand") throw new Error("Expected a single command");
          return processOutput(answer(command.command, command.args.map(String)));
        }),
      );
      expect(
        yield* runningLauncherVersion.pipe(
          Effect.provideService(HostProcess.Platform, "darwin"),
          Effect.provideService(ChildProcessSpawner.ChildProcessSpawner, spawner),
        ),
      ).toBe(expected);
    }),
  );
});
