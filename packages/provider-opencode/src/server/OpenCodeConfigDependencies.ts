// UpComputer: OpenCode 1.x `serve` installs its plugin package into each config directory with an
// in-process npm Arborist that took 2 to 4.5 GB and a full core for over a minute, so the server
// stopped answering mid-turn. Installing first with the binary's own Bun (about 3 s) leaves it
// nothing to do; any failure is logged and the server then behaves as it did before.
import * as NodeOS from "node:os";

import { parseSemver } from "@t3tools/shared/semver";
import * as Clock from "effect/Clock";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Option from "effect/Option";
import * as Path from "effect/Path";
import * as Schema from "effect/Schema";
import * as Semaphore from "effect/Semaphore";

import type { OpenCodeRuntime } from "./OpenCodeRuntime.ts";

const OPENCODE_PLUGIN_PACKAGE = "@opencode-ai/plugin";
const DEPENDENCY_KEYS = [
  "dependencies",
  "devDependencies",
  "peerDependencies",
  "optionalDependencies",
] as const;
// A registry that drops packets never fails Bun; one capped try per directory keeps starts fast.
const INSTALL_TIMEOUT = "20 seconds";
// The copy OpenCodeInstallation puts at `<home>/tools/opencode/<version>/opencode`.
const MANAGED_BINARY = /[\\/]tools[\\/]opencode[\\/]([^\\/]+)[\\/]opencode(?:\.exe)?$/u;

class OpenCodeConfigInstallError extends Schema.TaggedError<OpenCodeConfigInstallError>()(
  "OpenCodeConfigInstallError",
  { exitCode: Schema.Number, stderr: Schema.String },
) {}

const JsonText = Schema.fromJsonString(Schema.Unknown);
const decodeJson = Schema.decodeUnknownOption(JsonText);
const encodeJson = Schema.encodeUnknownOption(JsonText);

type Environment = Readonly<Record<string, string | undefined>>;
type RunOpenCodeCommand = OpenCodeRuntime["Service"]["runOpenCodeCommand"];
type JsonObject = Record<string, unknown>;

const isObject = (value: unknown): value is JsonObject =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const dependencyNames = (value: unknown): ReadonlyArray<string> =>
  isObject(value) ? Object.keys(value) : [];

/** The version of the app-managed OpenCode when it is 1.x, the only copy this prepares for. */
export function managedOpenCodeV1Version(binaryPath: string): string | null {
  const version = MANAGED_BINARY.exec(binaryPath)?.[1];
  const major = version === undefined ? undefined : parseSemver(version)?.major;
  return version !== undefined && major === 1 ? version : null;
}

/** OpenCode's own rule (core/src/npm.ts): installed once every declared name is in the lock root. */
export function openCodeDependenciesSatisfied(input: {
  readonly nodeModulesExists: boolean;
  readonly packageJson: unknown;
  readonly packageLock: unknown;
}): boolean {
  if (!input.nodeModulesExists) return false;
  const declared = new Set([
    ...DEPENDENCY_KEYS.flatMap((key) =>
      dependencyNames(isObject(input.packageJson) ? input.packageJson[key] : undefined),
    ),
    OPENCODE_PLUGIN_PACKAGE,
  ]);
  const packages = isObject(input.packageLock) ? input.packageLock["packages"] : undefined;
  const root = isObject(packages) ? packages[""] : undefined;
  const locked = new Set(
    DEPENDENCY_KEYS.flatMap((key) => dependencyNames(isObject(root) ? root[key] : undefined)),
  );
  for (const name of declared) if (!locked.has(name)) return false;
  return true;
}

/** OpenCode adds the plugin at its own version, without a range prefix. */
export function withOpenCodePlugin(packageJson: unknown, version: string): JsonObject {
  const base = isObject(packageJson) ? packageJson : {};
  const dependencies = isObject(base["dependencies"]) ? base["dependencies"] : {};
  return { ...base, dependencies: { ...dependencies, [OPENCODE_PLUGIN_PACKAGE]: version } };
}

/** Records the declared dependencies in the lock root, which is all OpenCode's check reads. */
export function withLockedDependencies(packageLock: unknown, packageJson: JsonObject): JsonObject {
  const base = isObject(packageLock)
    ? packageLock
    : { name: "opencode", lockfileVersion: 3, requires: true };
  const packages = isObject(base["packages"]) ? base["packages"] : {};
  const root = isObject(packages[""]) ? packages[""] : {};
  const nextRoot: JsonObject = { ...root };
  for (const key of DEPENDENCY_KEYS) {
    const declared = packageJson[key];
    if (!isObject(declared)) continue;
    nextRoot[key] = { ...(isObject(root[key]) ? root[key] : {}), ...declared };
  }
  return { ...base, packages: { ...packages, "": nextRoot } };
}

export interface PrepareOpenCodeConfigDependenciesInput {
  readonly binaryPath: string;
  readonly environment?: Environment;
}

/** Wraps OpenCodeRuntime's command runner; `prepare` runs before a managed 1.x server starts. */
export const makeOpenCodeConfigDependencies = Effect.fnUntraced(function* (
  runCommand: RunOpenCodeCommand,
) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  // One install at a time, so a status probe and a session starting together do not race.
  const lock = yield* Semaphore.make(1);
  // Directories already tried; a failed or interrupted try is not repeated while the server runs.
  const attempted = new Set<string>();

  const exists = (file: string) => fs.exists(file).pipe(Effect.orElseSucceed(() => false));
  const readJson = (file: string) =>
    fs.readFileString(file).pipe(
      Effect.map((text) => Option.getOrUndefined(decodeJson(text))),
      Effect.orElseSucceed((): unknown => undefined),
    );
  const writeJson = (file: string, value: unknown) =>
    fs.writeFileString(file, `${Option.getOrElse(encodeJson(value), () => "{}")}\n`);

  const isSatisfied = Effect.fnUntraced(function* (directory: string) {
    return openCodeDependenciesSatisfied({
      nodeModulesExists: yield* exists(path.join(directory, "node_modules")),
      packageJson: yield* readJson(path.join(directory, "package.json")),
      packageLock: yield* readJson(path.join(directory, "package-lock.json")),
    });
  });

  /** The directories OpenCode 1.x installs into, leaving out project `.opencode` folders. */
  const configDirectories = (environment: Environment) => {
    const home = environment.HOME || environment.USERPROFILE || NodeOS.homedir();
    const configRoot = environment.XDG_CONFIG_HOME || path.join(home, ".config");
    const directories = [
      path.join(configRoot, "opencode"),
      path.join(home, ".opencode"),
      ...(environment.OPENCODE_CONFIG_DIR ? [environment.OPENCODE_CONFIG_DIR] : []),
    ].map((directory) => path.resolve(directory));
    return { home, directories: Array.from(new Set(directories)) };
  };

  const install = Effect.fnUntraced(function* (
    input: { readonly binaryPath: string; readonly environment: Environment },
    home: string,
    directory: string,
    version: string,
  ) {
    const packageJsonPath = path.join(directory, "package.json");
    const lockPath = path.join(directory, "package-lock.json");
    const bunLockPath = path.join(directory, "bun.lock");
    const hadBunLock = yield* exists(bunLockPath);
    const packageJson = withOpenCodePlugin(yield* readJson(packageJsonPath), version);
    yield* writeJson(packageJsonPath, packageJson);
    const startedAt = yield* Clock.currentTimeMillis;
    const result = yield* runCommand({
      binaryPath: input.binaryPath,
      args: ["install", "--no-save", "--ignore-scripts", "--no-progress"],
      cwd: directory,
      environment: {
        ...input.environment,
        BUN_BE_BUN: "1",
        // Keep Bun's download cache with OpenCode's own rather than in a new ~/.bun.
        BUN_INSTALL_CACHE_DIR: path.join(
          input.environment.XDG_CACHE_HOME || path.join(home, ".cache"),
          "opencode",
          "bun-install",
        ),
      },
    }).pipe(
      Effect.timeout(INSTALL_TIMEOUT),
      // Bun migrates package-lock.json into a bun.lock even with --no-save; OpenCode never reads it.
      Effect.ensuring(
        hadBunLock ? Effect.void : fs.remove(bunLockPath, { force: true }).pipe(Effect.ignore),
      ),
    );
    if (result.code !== 0) {
      return yield* new OpenCodeConfigInstallError({
        exitCode: result.code,
        stderr: result.stderr.trim().slice(-500),
      });
    }
    yield* writeJson(lockPath, withLockedDependencies(yield* readJson(lockPath), packageJson));
    yield* Effect.logInfo("Installed OpenCode config dependencies before starting its server", {
      directory,
      version,
      durationMs: (yield* Clock.currentTimeMillis) - startedAt,
    });
  });

  const prepare = Effect.fn("OpenCodeConfigDependencies.prepare")(function* (
    input: PrepareOpenCodeConfigDependenciesInput,
  ) {
    const version = managedOpenCodeV1Version(input.binaryPath);
    if (version === null) return;
    const environment = input.environment ?? process.env;
    const { home, directories } = configDirectories(environment);
    const [globalDirectory] = directories;
    // OpenCode creates its global config directory itself; the others count only if they exist.
    if (globalDirectory !== undefined) {
      yield* fs.makeDirectory(globalDirectory, { recursive: true }).pipe(Effect.ignore);
    }
    for (const directory of directories) {
      if (attempted.has(directory) || !(yield* exists(directory))) continue;
      if (yield* isSatisfied(directory)) continue;
      yield* lock.withPermit(
        Effect.gen(function* () {
          if (attempted.has(directory) || (yield* isSatisfied(directory))) return;
          attempted.add(directory);
          yield* install({ binaryPath: input.binaryPath, environment }, home, directory, version);
        }).pipe(
          Effect.catchCause((cause) =>
            Effect.logWarning(
              "Could not install OpenCode config dependencies; OpenCode will try itself",
              { directory, cause },
            ),
          ),
        ),
      );
    }
  });

  const runOpenCodeCommand: RunOpenCodeCommand = (input) =>
    (input.args[0] === "--version" ? Effect.void : prepare(input)).pipe(
      Effect.andThen(runCommand(input)),
    );

  return { prepare, runOpenCodeCommand } as const;
});
