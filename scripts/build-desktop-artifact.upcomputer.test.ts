// @effect-diagnostics nodeBuiltinImport:off - Tests use Node's glob matcher to verify electron-builder exclusions.
import * as NodeModule from "node:module";
import * as NodePath from "node:path";

import * as NodeServices from "@effect/platform-node/NodeServices";
import { createPackage, getRawHeader, type DirectoryRecord } from "@electron/asar";
import { assert, it } from "@effect/vitest";
import * as ConfigProvider from "effect/ConfigProvider";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Path from "effect/Path";

import * as HostProcess from "@t3tools/shared/HostProcess";
import { createBuildConfig, packWindowsServerAsar } from "./build-desktop-artifact.ts";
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
  yield* packWindowsServerAsar({ sourceDir, asarPath, arch: "x64" });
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
          });
          yield* verifyWindowsComputerUseSidecar({ ...app, targetArch });
        }),
      ),
  );

  it.effect("rejects a server.asar without the target's computer use executable", () =>
    Effect.scoped(
      Effect.gen(function* () {
        const app = yield* makePackagedApp({
          executables: [windowsComputerUseSidecarEntry("arm64")],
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
