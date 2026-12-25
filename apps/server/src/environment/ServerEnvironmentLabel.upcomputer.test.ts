import { assert, it } from "@effect/vitest";
import * as HostProcess from "@t3tools/shared/HostProcess";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as ChildProcessSpawner from "effect/process/ChildProcessSpawner";

import * as ProcessRunner from "../processRunner.ts";
import { resolveServerEnvironmentLabel } from "./ServerEnvironmentLabel.ts";

const labelFor = (platform: string, hostname: string) =>
  resolveServerEnvironmentLabel({ cwdBaseName: "WDAGUtilityAccount" }).pipe(
    Effect.provideService(HostProcess.Platform, platform as typeof HostProcess.Platform.Service),
    Effect.provideService(HostProcess.Hostname, hostname),
    Effect.provide(
      Layer.mergeAll(
        FileSystem.layerNoop({ exists: () => Effect.succeed(false) }),
        ProcessRunner.layer.pipe(
          Layer.provide(
            Layer.succeed(
              ChildProcessSpawner.ChildProcessSpawner,
              ChildProcessSpawner.make(() => Effect.die("no OS name probe in this test")),
            ),
          ),
        ),
      ),
    ),
  );

it.effect("names a machine whose hostname is a GUID by its platform", () =>
  Effect.gen(function* () {
    // Windows Sandbox (QA of 0.0.43) showed "bc9ec60f-c383-42d4-874b-8bf…" as the computer's name.
    assert.equal(yield* labelFor("win32", "bc9ec60f-c383-42d4-874b-8bf6a2d1e0c4"), "Windows PC");
    assert.equal(yield* labelFor("win32", "DESKTOP-4F2K9QX"), "DESKTOP-4F2K9QX");
  }),
);
