// oxlint-disable-next-line effecttsgo/node-builtin-import -- runs the installed launcher like a terminal would.
import * as NodeChildProcess from "node:child_process";

import * as NodeServices from "@effect/platform-node/NodeServices";
import { expect, it } from "@effect/vitest";
import * as HostProcess from "@t3tools/shared/HostProcess";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Path from "effect/Path";
import * as ChildProcess from "effect/process/ChildProcess";
import * as ChildProcessSpawner from "effect/process/ChildProcessSpawner";

import * as DesktopAppSettings from "../settings/DesktopAppSettings.ts";
import * as DesktopWslEnvironment from "../wsl/DesktopWslEnvironment.ts";
import { buildWslCliCommandScript } from "../wsl/wslCliCommand.ts";
import * as DesktopCliCommand from "./DesktopCliCommand.ts";
import * as DesktopEnvironment from "./DesktopEnvironment.ts";

const hasPosixShell = NodeChildProcess.spawnSync("sh", ["-c", "true"]).status === 0;

/** The Windows app with WSL only on, and the programs it spawned. */
const wslOnlyCommand = Effect.fn(function* (
  home: string,
  archive: { readonly sha256: string } | null,
) {
  const path = yield* Path.Path;
  const fs = yield* FileSystem.FileSystem;
  const baseDir = path.join(home, ".upcomputer");
  const resourcesPath = path.join(home, "resources");
  yield* fs.makeDirectory(path.join(baseDir, "userdata"), { recursive: true });
  yield* fs.makeDirectory(resourcesPath, { recursive: true });
  if (archive !== null) {
    yield* fs.writeFileString(path.join(resourcesPath, "wsl-runtime.tar.gz"), "");
    yield* fs.writeFileString(
      path.join(resourcesPath, "wsl-runtime.tar.gz.sha256"),
      archive.sha256,
    );
  }
  const spawned: Array<string> = [];
  const windows = { path: "C:\\Tools" };
  const command = yield* DesktopCliCommand.make.pipe(
    Effect.provideService(
      DesktopEnvironment.DesktopEnvironment,
      DesktopEnvironment.DesktopEnvironment.of({
        path,
        platform: "win32",
        isPackaged: true,
        homeDirectory: home,
        baseDir,
        resourcesPath,
        stateDir: path.join(baseDir, "userdata"),
        desktopSettingsPath: path.join(baseDir, "userdata", "desktop-settings.json"),
        serverRoot: path.join(resourcesPath, "server.asar"),
        appImagePath: Option.none(),
      } as unknown as DesktopEnvironment.DesktopEnvironment["Service"]),
    ),
    Effect.provideService(HostProcess.Environment, { PATH: "" }),
    Effect.provideService(DesktopCliCommand.WindowsUserPathStore, {
      read: () => Promise.resolve(windows.path),
      write: (value) => {
        windows.path = value;
        return Promise.resolve();
      },
    }),
    Effect.provideService(
      ChildProcessSpawner.ChildProcessSpawner,
      ChildProcessSpawner.make((spawn) =>
        Effect.suspend(() => {
          spawned.push((spawn as ChildProcess.StandardCommand).command);
          return Effect.die("no program runs in this test");
        }),
      ),
    ),
    Effect.provide(
      Layer.mergeAll(
        DesktopAppSettings.layerTest({
          ...DesktopAppSettings.DEFAULT_DESKTOP_SETTINGS,
          wslOnly: true,
          wslBackendEnabled: true,
          wslDistro: "Ubuntu",
          localEnvironmentEnabled: true,
        }),
        DesktopWslEnvironment.layerTest({ isAvailable: true }),
      ),
    ),
  );
  return { command, spawned, windows, launcher: path.join(baseDir, "bin", "up.cmd") };
});

it.layer(NodeServices.layer)("up command with WSL only on", (it) => {
  it.effect.each<{ readonly name: string; readonly archive: { readonly sha256: string } | null }>([
    { name: "ships no Linux runtime", archive: null },
    { name: "ships one without a valid hash", archive: { sha256: "not a hash" } },
  ])("uses the Windows launcher when the app $name", ({ archive }) =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const home = yield* fs.makeTempDirectoryScoped();
      const { command, spawned, windows, launcher } = yield* wslOnlyCommand(home, archive);

      const installed = yield* command.install;
      expect(installed).toMatchObject({
        supported: true,
        installedPath: launcher,
        onPath: true,
        launcherPath: launcher,
      });
      expect(installed.wslDistro).toBeUndefined();
      expect(yield* fs.exists(launcher)).toBe(true);
      expect(windows.path).toBe(`C:\\Tools;${path.dirname(launcher)}`);

      expect(yield* command.uninstall).toMatchObject({ installedPath: null, onPath: false });
      expect(windows.path).toBe("C:\\Tools");
      expect(spawned).toEqual([]);
    }),
  );

  it.effect("asks the distro when the app ships its Linux runtime", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const home = yield* fs.makeTempDirectoryScoped();
      const { command, spawned, windows, launcher } = yield* wslOnlyCommand(home, {
        sha256: "a".repeat(64),
      });
      yield* command.install.pipe(Effect.exit);
      expect(spawned).toEqual(["wsl.exe"]);
      expect(windows.path).toBe("C:\\Tools");
      expect(yield* fs.exists(launcher)).toBe(false);
    }),
  );

  it.effect.skipIf(!hasPosixShell)("never runs upstream's runtime in the same distro", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const home = yield* fs.realPath(yield* fs.makeTempDirectoryScoped());
      const shared = path.join(home, "shared");
      const env = { HOME: home, PATH: "/usr/bin:/bin", WSL_DISTRO_NAME: "Ubuntu" };
      const addRuntime = Effect.fn(function* (parent: string, output: string) {
        const directory = path.join(parent, "current");
        yield* fs.makeDirectory(directory, { recursive: true });
        yield* fs.writeFileString(path.join(directory, "t3"), `#!/bin/sh\necho ${output}\n`, {
          mode: 0o755,
        });
      });
      yield* addRuntime(path.join(home, ".t3", "wsl-runtime"), "t3code");
      yield* addRuntime(path.join(shared, "wsl-runtime"), "t3code");
      NodeChildProcess.spawnSync("sh", ["-s"], {
        env,
        input: buildWslCliCommandScript("install"),
      });
      const up = (extra: Record<string, string> = {}) =>
        NodeChildProcess.spawnSync(path.join(home, ".local", "bin", "up"), [], {
          env: { ...env, ...extra },
          encoding: "utf8",
        });

      expect(up()).toMatchObject({ status: 127, stdout: "" });
      expect(up({ T3CODE_HOME: shared })).toMatchObject({ status: 127, stdout: "" });

      yield* addRuntime(path.join(home, ".upcomputer", "upcomputer-wsl-runtime"), "ours");
      yield* addRuntime(path.join(shared, "upcomputer-wsl-runtime"), "ours-shared");
      expect(up()).toMatchObject({ status: 0, stdout: "ours\n" });
      expect(up({ T3CODE_HOME: shared })).toMatchObject({ status: 0, stdout: "ours-shared\n" });
    }),
  );
});
