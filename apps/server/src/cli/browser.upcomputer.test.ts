import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, it } from "@effect/vitest";
import * as HostProcess from "@t3tools/shared/HostProcess";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Sink from "effect/Sink";
import * as Stream from "effect/Stream";
import * as ChildProcessSpawner from "effect/process/ChildProcessSpawner";

import { setupBaseDir } from "./browser.ts";

const getent = ChildProcessSpawner.make((command) =>
  Effect.sync(() => {
    if (command._tag !== "StandardCommand" || command.command !== "getent") {
      throw new Error("Expected only a getent lookup");
    }
    const output = new TextEncoder().encode("me:x:1000:1000::/home/me:/bin/bash\n");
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
  }),
);

it.layer(NodeServices.layer)("up browser setup (Up.computer)", (it) => {
  it.effect("under sudo, defaults to the invoking user's ~/.upcomputer", () =>
    Effect.gen(function* () {
      assert.strictEqual(yield* setupBaseDir(Option.none()), "/home/me/.upcomputer");
    }).pipe(
      Effect.provideService(HostProcess.Environment, { SUDO_USER: "me" }),
      Effect.provideService(ChildProcessSpawner.ChildProcessSpawner, getent),
    ),
  );
});
