import * as NodeCrypto from "@effect/platform-node/NodeCrypto";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { expect, it } from "@effect/vitest";
import * as HostProcess from "@t3tools/shared/HostProcess";
import * as Digest from "effect/crypto/Digest";
import * as Effect from "effect/Effect";
import * as Hex from "effect/encoding/Hex";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as PlatformError from "effect/PlatformError";
import * as Sink from "effect/Sink";
import * as Stream from "effect/Stream";
import * as HttpClient from "effect/http/HttpClient";
import * as HttpClientResponse from "effect/http/HttpClientResponse";
import * as ChildProcessSpawner from "effect/process/ChildProcessSpawner";
import * as ModelManifest from "./ModelManifest.ts";
import * as OpenCodeInstallation from "./OpenCodeInstallation.ts";

const archive = new TextEncoder().encode("archive");

/** Installs with a fake `tar` and OpenCode, so it runs the same on every platform. */
const install = Effect.fn("test.installOpenCode")(function* (behavior: {
  readonly tarExit?: number;
  /** Antivirus takes the program away once it is unpacked. */
  readonly removed?: boolean;
  /** An earlier copy is damaged, and another program holds one of its files open. */
  readonly locked?: boolean;
  /** What `--version` prints for the OpenCode on PATH. */
  readonly local?: string;
  /** A manifest the app downloaded after it was built. */
  readonly manifest?: ModelManifest.ModelManifestData;
}) {
  const fs = yield* FileSystem.FileSystem;
  const baseDir = yield* fs.makeTempDirectoryScoped({ prefix: "t3-opencode-Łukasz-" });
  const localDirectory = `${baseDir}/local`;
  yield* fs.makeDirectory(localDirectory);
  yield* fs.writeFileString(`${localDirectory}/opencode.exe`, "program");
  if (behavior.locked) {
    yield* fs.makeDirectory(`${baseDir}/tools/opencode/1.19.3`, { recursive: true });
  }
  const digest = yield* Digest.Digest;
  const tarRuns: Array<{ readonly args: ReadonlyArray<string>; readonly cwd: string | undefined }> =
    [];
  const spawner = ChildProcessSpawner.make((command) =>
    Effect.gen(function* () {
      if (command._tag !== "StandardCommand") return yield* Effect.die("unexpected pipeline");
      const isTar = command.command.includes("tar");
      const { cwd } = command.options;
      if (isTar) tarRuns.push({ args: command.args.map(String), cwd });
      if (isTar && command.args[0] === "-xf" && behavior.removed !== true) {
        yield* fs
          .writeFileString(`${cwd}/${command.args.at(-1)}/opencode.exe`, "program")
          .pipe(Effect.orDie);
      }
      const isLocal = command.command.includes("local");
      const stdout = isTar ? "opencode.exe\n" : isLocal ? `${behavior.local}\n` : "1.19.3\n";
      const code = ChildProcessSpawner.ExitCode(isTar ? (behavior.tarExit ?? 0) : 0);
      return ChildProcessSpawner.makeHandle({
        pid: ChildProcessSpawner.ProcessId(1),
        exitStatus: Effect.succeed({ _tag: "Exited", code }),
        exitCode: Effect.succeed(code),
        isRunning: Effect.succeed(false),
        kill: () => Effect.void,
        unref: Effect.succeed(Effect.void),
        stdin: Sink.drain,
        stdout: Stream.succeed(new TextEncoder().encode(stdout)),
        stderr: Stream.empty,
        all: Stream.empty,
        getInputFd: () => Sink.drain,
        getOutputFd: () => Stream.empty,
      });
    }),
  );
  const manifest = behavior.manifest ?? ModelManifest.BUNDLED_MODEL_MANIFEST;
  const installation = yield* OpenCodeInstallation.makeOpenCodeInstallation({
    baseDir,
    releaseAsset: {
      version: "1.19.3",
      url: "https://github.com/anomalyco/opencode/releases/download/test/opencode-test.zip",
      sha256: Hex.encode(yield* digest.digest(Digest.sha256, archive).pipe(Effect.orDie)),
      archiveBytes: archive.length,
    },
  }).pipe(
    Effect.provideService(ModelManifest.ModelManifest, {
      current: Effect.succeed(manifest),
      refresh: Effect.succeed(manifest),
      forceRefresh: Effect.succeed(manifest),
      refreshOnDemand: Effect.succeed(manifest),
      refreshInBackground: Effect.void,
    }),
    Effect.provideService(ChildProcessSpawner.ChildProcessSpawner, spawner),
    Effect.provideService(HostProcess.Platform, "win32"),
    Effect.provideService(HostProcess.Architecture, "x64"),
    Effect.provideService(HostProcess.Environment, {
      PATH: behavior.local ? localDirectory : "",
      PATHEXT: ".exe",
    }),
    Effect.provideService(FileSystem.FileSystem, {
      ...fs,
      rename: (from, to) =>
        behavior.locked
          ? Effect.fail(
              PlatformError.systemError({
                _tag: "PermissionDenied",
                module: "FileSystem",
                method: "rename",
                pathOrDescriptor: from,
              }),
            )
          : fs.rename(from, to),
    }),
    Effect.provideService(
      HttpClient.HttpClient,
      HttpClient.make((request) =>
        Effect.sync(() => HttpClientResponse.fromWeb(request, new Response(archive))),
      ),
    ),
  );
  yield* installation.start;
  const state = yield* installation.changes.pipe(
    Stream.filter(({ phase }) => phase === "succeeded" || phase === "failed"),
    Stream.runHead,
    Effect.map(Option.getOrThrow),
  );
  return { state, tarRuns };
});

const layer = Layer.mergeAll(NodeServices.layer, NodeCrypto.layer);

it.effect("never hands Windows' tar the user's folder, whose letters it may not read", () =>
  Effect.gen(function* () {
    const { state, tarRuns } = yield* install({});
    expect(state).toMatchObject({ phase: "succeeded", installedVersion: "1.19.3" });
    expect(tarRuns.map(({ args }) => args)).toEqual([
      ["-tf", "opencode-test.zip"],
      ["-xf", "opencode-test.zip", "-C", "runtime"],
    ]);
    expect(tarRuns.every(({ cwd }) => cwd?.includes("Łukasz"))).toBe(true);
  }).pipe(Effect.scoped, Effect.provide(layer)),
);

it.effect.each([
  ["1.19.3", "local"],
  ["opencode v2.0.18", "local"],
  ["opencode v2.0.17", "managed"],
  ["opencode v2.0.0", "managed"],
  ["1.14.18", "managed"],
] as const)("answers an OpenCode on PATH that prints %s with a %s copy", ([local, source]) =>
  Effect.gen(function* () {
    const { state } = yield* install({ local });
    expect(state).toMatchObject({ phase: "succeeded", source });
  }).pipe(Effect.scoped, Effect.provide(layer)),
);

it.effect("does not take an OpenCode on PATH that a newer manifest withdrew", () =>
  Effect.gen(function* () {
    const { state } = yield* install({
      local: "opencode v2.0.18",
      manifest: {
        ...ModelManifest.BUNDLED_MODEL_MANIFEST,
        compatibility: [
          {
            driver: "opencode",
            t3CodeRange: ">=0.0.42",
            ranges: [{ range: ">=2.0.0", status: "unsupported" }],
          },
        ],
      },
    });
    expect(state).toMatchObject({ phase: "succeeded", source: "managed" });
  }).pipe(Effect.scoped, Effect.provide(layer)),
);

// Live: the rename is retried for a second before it counts as locked.
it.live("says that files in use, not the disk, stopped a reinstall", () =>
  Effect.gen(function* () {
    const { state } = yield* install({ locked: true });
    expect(state).toMatchObject({ phase: "failed", failureReason: "install_locked" });
    expect(state.message).not.toMatch(/disk/u);
  }).pipe(Effect.scoped, Effect.provide(layer)),
);

it.effect.each([
  ["an archive that does not unpack", { tarExit: 1 }, "install_unpack"],
  ["a program removed after unpacking", { removed: true }, "install_check"],
] as const)("names the failed step for %s", ([, behavior, failureReason]) =>
  Effect.gen(function* () {
    const { state } = yield* install(behavior);
    expect(state).toMatchObject({ phase: "failed", failureReason });
  }).pipe(Effect.scoped, Effect.provide(layer)),
);
