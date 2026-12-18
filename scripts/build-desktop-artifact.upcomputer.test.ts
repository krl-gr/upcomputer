// oxlint-disable effecttsgo/node-builtin-import -- Tests use Node's glob matcher to verify electron-builder exclusions.
import * as NodeModule from "node:module";
import * as NodePath from "node:path";

import * as NodeServices from "@effect/platform-node/NodeServices";
import {
  createPackage,
  createPackageWithOptions,
  getRawHeader,
  type DirectoryRecord,
} from "@electron/asar";
import { assert, it } from "@effect/vitest";
import * as ConfigProvider from "effect/ConfigProvider";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Path from "effect/Path";

import * as HostProcess from "@t3tools/shared/HostProcess";
import {
  createBuildConfig,
  LINUX_REQUIRED_RESOURCE_EXECUTABLES,
  LinuxPackagedPayloadValidationError,
  packWindowsServerAsar,
  resolveWindowsServerAsarIgnoreGlobs,
  validateLinuxPackagedPayload,
} from "./build-desktop-artifact.ts";
import {
  ComputerUseLockedUseShippedError,
  verifyComputerUseLockedUseExcluded,
} from "./lib/computer-use-locked-use.ts";
import {
  verifyWindowsComputerUseSidecar,
  WindowsComputerUseSidecarMissingError,
  windowsComputerUseSidecarEntry,
} from "./lib/windows-computer-use-sidecar.ts";

it.layer(NodeServices.layer)("build-desktop-artifact (Up.computer)", (it) => {
  it.effect("Windows builds ship no prepared server bytecode; macOS builds still do", () =>
    Effect.gen(function* () {
      const win = yield* createBuildConfig(
        "win",
        "nsis",
        "1.2.3",
        false,
        false,
        undefined,
        undefined,
      );
      assert.notProperty(win, "afterPack");

      const mac = yield* createBuildConfig(
        "mac",
        "dmg",
        "1.2.3",
        false,
        false,
        undefined,
        undefined,
      );
      assert.match(String(mac.afterPack), /[\\/]scripts[\\/]prepare-server-compile-cache\.cjs$/);
    }).pipe(
      Effect.provideService(HostProcess.Platform, "win32"),
      Effect.provide(ConfigProvider.layer(ConfigProvider.fromEnv({ env: {} }))),
    ),
  );

  it.effect("the .deb installs Up.computer's AppStream metadata, not T3 Code's", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const linux = yield* createBuildConfig(
        "linux",
        "AppImage",
        "1.2.3",
        false,
        false,
        undefined,
        undefined,
      );
      const { fpm } = linux.deb as { fpm: ReadonlyArray<string> };
      const metainfo = fpm.find((mapping) => mapping.includes("/usr/share/metainfo/"));
      assert.isDefined(metainfo);
      const [source, target] = metainfo.split("=");
      assert.strictEqual(target, "/usr/share/metainfo/computer.up.upcomputer.metainfo.xml");
      const xml = yield* fs.readFileString(source!);
      assert.include(xml, "<id>computer.up.upcomputer</id>");
      assert.include(xml, '<launchable type="desktop-id">upcomputer.desktop</launchable>');
      assert.notMatch(xml, /T3|t3code|t3\.codes|pingdotgg/);
    }).pipe(
      Effect.provideService(HostProcess.Platform, "linux"),
      Effect.provide(ConfigProvider.layer(ConfigProvider.fromEnv({ env: {} }))),
    ),
  );
});

function unpackedEntries(directory: DirectoryRecord, parent = ""): string[] {
  return Object.entries(directory.files).flatMap(([name, entry]) => {
    const entryPath = parent ? `${parent}/${name}` : name;
    if ("files" in entry) return unpackedEntries(entry, entryPath);
    return entry.unpacked ? [entryPath] : [];
  });
}

/** Packs server.asar into resources/ the way the Windows build stages it. */
const makePackagedApp = Effect.fn("test.makePackagedApp")(function* (input: {
  readonly executables: ReadonlyArray<string>;
  readonly arch?: "x64" | "arm64";
}) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const tempDir = yield* fs.makeTempDirectoryScoped({ prefix: "t3-windows-computer-use-test-" });
  const sourceDir = path.join(tempDir, "server");
  for (const file of ["apps/server/dist/bin.mjs", ...input.executables]) {
    yield* fs.makeDirectory(path.dirname(path.join(sourceDir, file)), { recursive: true });
    yield* fs.writeFileString(path.join(sourceDir, file), "MZ");
  }
  const packagedAppDir = path.join(tempDir, "win-unpacked");
  const asarPath = path.join(packagedAppDir, "resources", "server.asar");
  yield* fs.makeDirectory(path.dirname(asarPath), { recursive: true });
  yield* packWindowsServerAsar({ sourceDir, asarPath, arch: input.arch ?? "x64" });
  return { packagedAppDir, unpackedFiles: unpackedEntries(getRawHeader(asarPath).header) };
});

it.layer(NodeServices.layer)("verifyWindowsComputerUseSidecar (Up.computer)", (it) => {
  it.effect.each(["x64", "arm64"] as const)(
    "accepts a %s server.asar that unpacked the computer use executable",
    (targetArch) =>
      Effect.scoped(
        Effect.gen(function* () {
          const app = yield* makePackagedApp({
            executables: [windowsComputerUseSidecarEntry(targetArch)],
            arch: targetArch,
          });
          yield* verifyWindowsComputerUseSidecar({ ...app, targetArch });
        }),
      ),
  );

  it.effect("rejects a server.asar without the target's computer use executable", () =>
    Effect.scoped(
      Effect.gen(function* () {
        const app = yield* makePackagedApp({
          executables: ["node_modules/node-pty/build/Release/conpty.dll"],
        });
        const error = yield* verifyWindowsComputerUseSidecar({ ...app, targetArch: "x64" }).pipe(
          Effect.flip,
        );
        assert.instanceOf(error, WindowsComputerUseSidecarMissingError);
        assert.equal(
          error.expectedPath,
          "server.asar.unpacked/node_modules/open-computer-use/dist/windows/amd64/open-computer-use.exe",
        );
      }),
    ),
  );

  it.effect("rejects an executable the archive declares but the unpacked folder lacks", () =>
    Effect.scoped(
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const path = yield* Path.Path;
        const entry = windowsComputerUseSidecarEntry("x64");
        const app = yield* makePackagedApp({ executables: [entry] });
        yield* fs.remove(path.join(app.packagedAppDir, "resources", "server.asar.unpacked", entry));
        const error = yield* verifyWindowsComputerUseSidecar({ ...app, targetArch: "x64" }).pipe(
          Effect.flip,
        );
        assert.instanceOf(error, WindowsComputerUseSidecarMissingError);
      }),
    ),
  );
});

const SIDECAR_APP = "node_modules/open-computer-use/dist/Open Computer Use.app";
const SIDECAR_EXECUTABLE = `${SIDECAR_APP}/Contents/MacOS/OpenComputerUse`;
const LOCKED_USE = `${SIDECAR_APP}/Contents/Resources/LockedUse`;

/** Every Locked Use file the installed open-computer-use ships, as the staged app names it. */
const installedLockedUseFiles = Effect.fn("test.installedLockedUseFiles")(function* () {
  const fs = yield* FileSystem.FileSystem;
  const serverRequire = NodeModule.createRequire(
    NodePath.join(import.meta.dirname, "../apps/server/package.json"),
  );
  const packageRoot = NodePath.dirname(serverRequire.resolve("open-computer-use/package.json"));
  const source = NodePath.join(
    packageRoot,
    "dist/Open Computer Use.app/Contents/Resources/LockedUse",
  );
  const files: string[] = [];
  for (const entry of yield* fs.readDirectory(source, { recursive: true })) {
    if ((yield* fs.stat(NodePath.join(source, entry))).type === "File") {
      files.push(`${LOCKED_USE}/${entry.replaceAll("\\", "/")}`);
    }
  }
  return files;
});

const packAsar = Effect.fn("test.packAsar")(function* (files: ReadonlyArray<string>) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const tempDir = yield* fs.makeTempDirectoryScoped({ prefix: "t3-locked-use-test-" });
  for (const file of files) {
    yield* fs.makeDirectory(path.dirname(path.join(tempDir, "app", file)), { recursive: true });
    yield* fs.writeFileString(path.join(tempDir, "app", file), "fixture");
  }
  const asarPath = path.join(tempDir, "app.asar");
  yield* Effect.promise(() => createPackage(path.join(tempDir, "app"), asarPath));
  return asarPath;
});

it.layer(NodeServices.layer)("open-computer-use Locked Use exclusion (Up.computer)", (it) => {
  it.effect.each(["arm64", "x64", "universal"] as const)(
    "the %s macOS build excludes every Locked Use file and keeps the sidecar",
    (arch) =>
      Effect.gen(function* () {
        const config = yield* createBuildConfig(
          "mac",
          "dmg",
          "1.2.3",
          false,
          false,
          undefined,
          undefined,
          false,
          arch,
        );
        const exclusions = (config.files as ReadonlyArray<string>).filter((glob) =>
          glob.startsWith("!"),
        );
        const excluded = (file: string) =>
          exclusions.some((glob) => NodePath.matchesGlob(file, glob.slice(1)));
        const lockedUse = yield* installedLockedUseFiles();
        assert.isNotEmpty(lockedUse);
        for (const file of [LOCKED_USE, ...lockedUse]) assert.isTrue(excluded(file), file);
        assert.isFalse(excluded(SIDECAR_EXECUTABLE));
      }).pipe(
        Effect.provideService(HostProcess.Platform, "darwin"),
        Effect.provide(ConfigProvider.layer(ConfigProvider.fromEnv({ env: {} }))),
      ),
  );

  it.effect("the Windows server.asar leaves Locked Use out", () =>
    Effect.scoped(
      Effect.gen(function* () {
        const app = yield* makePackagedApp({
          executables: [
            windowsComputerUseSidecarEntry("x64"),
            ...(yield* installedLockedUseFiles()),
          ],
        });
        yield* verifyComputerUseLockedUseExcluded(
          NodePath.join(app.packagedAppDir, "resources", "server.asar"),
        );
        yield* verifyWindowsComputerUseSidecar({ ...app, targetArch: "x64" });
      }),
    ),
  );

  it.effect("the packaged-app check rejects an app.asar that still holds Locked Use", () =>
    Effect.scoped(
      Effect.gen(function* () {
        const clean = yield* packAsar([SIDECAR_EXECUTABLE]);
        yield* verifyComputerUseLockedUseExcluded(clean);

        const shipped = yield* packAsar([SIDECAR_EXECUTABLE, `${LOCKED_USE}/OCULockService`]);
        const error = yield* verifyComputerUseLockedUseExcluded(shipped).pipe(Effect.flip);
        assert.instanceOf(error, ComputerUseLockedUseShippedError);
        assert.include(error.entry, "LockedUse");
      }),
    ),
  );
});

const SIDECAR_DIST = "node_modules/open-computer-use/dist";

/** Every file under the installed open-computer-use's dist/, as the staged app names it. */
const installedSidecarDistFiles = Effect.fn("test.installedSidecarDistFiles")(function* () {
  const fs = yield* FileSystem.FileSystem;
  const serverRequire = NodeModule.createRequire(
    NodePath.join(import.meta.dirname, "../apps/server/package.json"),
  );
  const source = NodePath.join(
    NodePath.dirname(serverRequire.resolve("open-computer-use/package.json")),
    "dist",
  );
  const files: string[] = [];
  for (const entry of yield* fs.readDirectory(source, { recursive: true })) {
    if ((yield* fs.stat(NodePath.join(source, entry))).type === "File") {
      files.push(`${SIDECAR_DIST}/${entry.replaceAll("\\", "/")}`);
    }
  }
  return { source, files };
});

const SIDECAR_TARGETS = [
  { platform: "mac", target: "dmg", arch: "arm64", kept: "Open Computer Use.app" },
  { platform: "mac", target: "dmg", arch: "x64", kept: "Open Computer Use.app" },
  { platform: "mac", target: "dmg", arch: "universal", kept: "Open Computer Use.app" },
  { platform: "linux", target: "AppImage", arch: "x64", kept: "linux/amd64" },
  { platform: "linux", target: "AppImage", arch: "arm64", kept: "linux/arm64" },
  { platform: "win", target: "nsis", arch: "x64", kept: "windows/amd64" },
  { platform: "win", target: "nsis", arch: "arm64", kept: "windows/arm64" },
] as const;
const HOST_PLATFORMS = { mac: "darwin", linux: "linux", win: "win32" } as const;

it.layer(NodeServices.layer)("open-computer-use per-target executables (Up.computer)", (it) => {
  it.effect.each(SIDECAR_TARGETS)(
    "the $platform $arch build ships only $kept",
    ({ platform, target, arch, kept }) =>
      Effect.gen(function* () {
        const config = yield* createBuildConfig(
          platform,
          target,
          "1.2.3",
          false,
          false,
          undefined,
          undefined,
          false,
          arch,
        );
        const fileExclusions = (config.files as ReadonlyArray<string>)
          .filter((glob) => glob.startsWith("!"))
          .map((glob) => glob.slice(1));
        // Windows packs the server, open-computer-use included, into server.asar.
        const exclusions =
          platform === "win"
            ? [...fileExclusions, ...resolveWindowsServerAsarIgnoreGlobs(arch)]
            : fileExclusions;
        const excluded = (file: string) =>
          exclusions.some((glob) => NodePath.matchesGlob(file, glob));
        const { files } = yield* installedSidecarDistFiles();
        const keptFiles = files.filter((file) => file.startsWith(`${SIDECAR_DIST}/${kept}/`));
        assert.isNotEmpty(keptFiles);
        for (const file of files) {
          if (!keptFiles.includes(file)) assert.isTrue(excluded(file), file);
        }
        const executable = keptFiles.find((file) =>
          /\/(OpenComputerUse|open-computer-use(\.exe)?)$/.test(file),
        );
        assert.isDefined(executable);
        assert.isFalse(excluded(executable), executable);
      }).pipe(
        Effect.provideService(HostProcess.Platform, HOST_PLATFORMS[platform]),
        Effect.provide(ConfigProvider.layer(ConfigProvider.fromEnv({ env: {} }))),
      ),
  );

  it.effect.each([
    { arch: "x64", appDir: "linux-unpacked", machine: 0x3e, other: "linux/arm64" },
    { arch: "arm64", appDir: "linux-arm64-unpacked", machine: 0xb7, other: "linux/amd64" },
  ] as const)(
    "the Linux $arch payload passes validation only without the other architecture's executable",
    ({ arch, appDir, machine, other }) =>
      Effect.scoped(
        Effect.gen(function* () {
          const fs = yield* FileSystem.FileSystem;
          const path = yield* Path.Path;
          const config = yield* createBuildConfig(
            "linux",
            "AppImage",
            "1.2.3",
            false,
            false,
            undefined,
            undefined,
            false,
            arch,
          );
          const excluded = (file: string) =>
            (config.files as ReadonlyArray<string>).some(
              (glob) => glob.startsWith("!") && NodePath.matchesGlob(file, glob.slice(1)),
            );
          const installed = yield* installedSidecarDistFiles();
          const linuxFiles = installed.files.filter((file) =>
            file.startsWith(`${SIDECAR_DIST}/linux/`),
          );
          const tempDir = yield* fs.makeTempDirectoryScoped({ prefix: "t3-linux-sidecar-test-" });

          const validate = Effect.fn(function* (name: string, files: ReadonlyArray<string>) {
            const sourceDir = path.join(tempDir, name, "app");
            for (const file of files) {
              const target = path.join(sourceDir, file);
              yield* fs.makeDirectory(path.dirname(target), { recursive: true });
              yield* fs.copyFile(
                path.join(installed.source, file.slice(`${SIDECAR_DIST}/`.length)),
                target,
              );
            }
            const resourcesDir = path.join(tempDir, name, "dist", appDir, "resources");
            for (const helper of LINUX_REQUIRED_RESOURCE_EXECUTABLES) {
              const helperPath = path.join(resourcesDir, helper);
              yield* fs.makeDirectory(path.dirname(helperPath), { recursive: true });
              yield* fs.writeFile(helperPath, linuxElfHeader(machine));
            }
            yield* Effect.promise(() =>
              createPackageWithOptions(sourceDir, path.join(resourcesDir, "app.asar"), {
                unpackDir: SIDECAR_DIST,
              }),
            );
            return yield* validateLinuxPackagedPayload({
              stageDistDir: path.join(tempDir, name, "dist"),
            }).pipe(Effect.provideService(HostProcess.Architecture, "ppc64"), Effect.exit);
          });

          const unpruned = yield* validate("unpruned", linuxFiles);
          assert.isTrue(unpruned._tag === "Failure");
          if (unpruned._tag === "Failure") {
            const error = unpruned.cause.reasons.find((reason) => reason._tag === "Fail")?.error;
            assert.instanceOf(error, LinuxPackagedPayloadValidationError);
            assert.include(error.wrongArchitectureFiles.join("\n"), `/dist/${other}/`);
          }

          const pruned = yield* validate(
            "pruned",
            linuxFiles.filter((file) => !excluded(file)),
          );
          assert.isTrue(pruned._tag === "Success");
        }),
      ).pipe(
        Effect.provideService(HostProcess.Platform, "linux"),
        Effect.provide(ConfigProvider.layer(ConfigProvider.fromEnv({ env: {} }))),
      ),
  );
});

function linuxElfHeader(machine: number) {
  const header = new Uint8Array(64);
  header.set([0x7f, 0x45, 0x4c, 0x46, 2, 1, 1]);
  header[18] = machine;
  return header;
}
