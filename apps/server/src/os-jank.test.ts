import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, it } from "@effect/vitest";
import { ClaudeSettings } from "@t3tools/contracts";
import * as HostProcess from "@t3tools/shared/HostProcess";
import {
  CommandAvailability,
  resolveCommandPath,
  WindowsShellEnvironment,
} from "@t3tools/shared/shell";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Path from "effect/Path";
import * as Schema from "effect/Schema";
import * as NodeOS from "node:os";

import { fixPath, PosixShellProbeExecFile, refreshWindowsPath, resolveBaseDir } from "./os-jank.ts";
import { checkClaudeProviderStatus } from "./provider/ClaudeProvider.ts";

const decodeClaudeSettings = Schema.decodeSync(ClaudeSettings);

it.layer(NodeServices.layer)((it) => {
  it.effect("defaults the server home to Up.computer's ~/.upcomputer", () =>
    Effect.gen(function* () {
      const path = yield* Path.Path;
      assert.equal(
        yield* resolveBaseDir(undefined).pipe(
          Effect.provideService(HostProcess.HomeDirectory, "/home/tester"),
        ),
        path.join("/home/tester", ".upcomputer"),
      );
    }),
  );
});

it.effect("hydrates PATH when the desktop handoff is absent", () =>
  Effect.gen(function* () {
    let calls = 0;
    const env: NodeJS.ProcessEnv = { SHELL: "/bin/bash", PATH: "/usr/bin" };

    yield* fixPath().pipe(
      Effect.provideService(HostProcess.Platform, "linux"),
      Effect.provideService(HostProcess.Environment, env),
      Effect.provideService(PosixShellProbeExecFile, () => {
        calls += 1;
        return "__T3CODE_ENV_PATH_START__\n/opt/tools/bin\n__T3CODE_ENV_PATH_END__\n";
      }),
      Effect.provide(NodeServices.layer),
    );

    assert.equal(calls, 1);
    const home = NodeOS.userInfo().homedir;
    assert.equal(
      env.PATH,
      `/opt/tools/bin:/usr/bin:${home}/.local/bin:${home}/.opencode/bin:${home}/.grok/bin`,
    );
  }),
);

// The native Claude and Codex installers write to ~/.local/bin and OpenCode's
// to ~/.opencode/bin, which a fresh login shell often lacks. The provider
// recheck after an onboarding install must find the CLI without restarting the
// server.
it.effect("finds a CLI installed into ~/.local/bin or ~/.opencode/bin after startup", () =>
  Effect.gen(function* () {
    const fileSystem = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const home = yield* fileSystem.makeTempDirectoryScoped({ prefix: "t3-local-bin-" });
    const env: NodeJS.ProcessEnv = { SHELL: "/bin/bash", HOME: home, PATH: "/usr/bin:/bin" };

    yield* fixPath().pipe(
      Effect.provideService(HostProcess.Platform, "linux"),
      Effect.provideService(HostProcess.Environment, env),
      Effect.provideService(
        PosixShellProbeExecFile,
        () => "__T3CODE_ENV_PATH_START__\n/usr/bin:/bin\n__T3CODE_ENV_PATH_END__\n",
      ),
    );
    assert.equal(
      env.PATH,
      `/usr/bin:/bin:${home}/.local/bin:${home}/.opencode/bin:${home}/.grok/bin`,
    );

    const settings = decodeClaudeSettings({ binaryPath: "t3-test-claude" });
    const noCapabilities = () => Effect.undefined;
    const before = yield* checkClaudeProviderStatus(settings, noCapabilities, env);
    assert.isFalse(before.installed);

    const binDirectory = path.join(home, ".local", "bin");
    const binary = path.join(binDirectory, "t3-test-claude");
    yield* fileSystem.makeDirectory(binDirectory, { recursive: true });
    yield* fileSystem.writeFileString(
      binary,
      `#!/bin/sh\nif [ "$1" = "--version" ]; then echo "2.1.0 (Claude Code)"; else echo '{"loggedIn":false}'; fi\n`,
    );
    yield* fileSystem.chmod(binary, 0o755);

    const after = yield* checkClaudeProviderStatus(settings, noCapabilities, env);
    assert.isTrue(after.installed);
    assert.equal(after.version, "2.1.0");

    const openCode = path.join(home, ".opencode", "bin", "t3-test-opencode");
    yield* fileSystem.makeDirectory(path.dirname(openCode), { recursive: true });
    yield* fileSystem.writeFileString(openCode, "#!/bin/sh\n");
    yield* fileSystem.chmod(openCode, 0o755);
    assert.equal(yield* resolveCommandPath("t3-test-opencode", { env }), openCode);
  }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
);

// The inherited PATH already holds the absolute fallback dirs, so each case only
// depends on whether the fixture HOME has ~/.local/bin, not on this host.
// Up.computer always adds the installers' CLI dirs, existing or not.
it.effect("falls back to existing CLI dirs when probes return no PATH", () =>
  Effect.gen(function* () {
    const fileSystem = yield* FileSystem.FileSystem;
    const cases = [
      {
        localBin: true,
        inherited: (home: string) =>
          `${home}/.nvm/bin:/usr/local/bin:/usr/bin:/opt/homebrew/bin:/usr/bin`,
        probe: "",
        expected: (home: string) =>
          `${home}/.nvm/bin:/usr/local/bin:/usr/bin:/opt/homebrew/bin:${home}/.local/bin:${home}/.opencode/bin:${home}/.grok/bin`,
      },
      {
        localBin: false,
        inherited: () => "/usr/local/bin:/opt/homebrew/bin:/usr/bin",
        probe: "",
        expected: (home: string) =>
          `/usr/local/bin:/opt/homebrew/bin:/usr/bin:${home}/.local/bin:${home}/.opencode/bin:${home}/.grok/bin`,
      },
      {
        localBin: true,
        inherited: () => "/usr/bin",
        probe: "__T3CODE_ENV_PATH_START__\n/opt/tools/bin\n__T3CODE_ENV_PATH_END__\n",
        expected: (home: string) =>
          `/opt/tools/bin:/usr/bin:${home}/.local/bin:${home}/.opencode/bin:${home}/.grok/bin`,
      },
    ];

    for (const testCase of cases) {
      const home = yield* fileSystem.makeTempDirectoryScoped();
      if (testCase.localBin) {
        yield* fileSystem.makeDirectory(`${home}/.local/bin`, { recursive: true });
      }
      const env: NodeJS.ProcessEnv = {
        HOME: home,
        SHELL: "/bin/zsh",
        PATH: testCase.inherited(home),
      };

      yield* fixPath().pipe(
        Effect.provideService(HostProcess.Platform, "darwin"),
        Effect.provideService(HostProcess.Environment, env),
        Effect.provideService(PosixShellProbeExecFile, () => testCase.probe),
      );

      assert.equal(env.PATH, testCase.expected(home));
    }
  }).pipe(Effect.provide(NodeServices.layer)),
);

const timedOut = (file: string) =>
  Object.assign(new Error(`spawnSync ${file} ETIMEDOUT`), { code: "ETIMEDOUT" });

it.effect("waits longer for a login shell that times out at startup", () =>
  Effect.gen(function* () {
    const env: NodeJS.ProcessEnv = { SHELL: "/bin/zsh", HOME: "/home/theo", PATH: "/usr/bin" };

    yield* fixPath().pipe(
      Effect.provideService(HostProcess.Platform, "linux"),
      Effect.provideService(HostProcess.Environment, env),
      Effect.provideService(PosixShellProbeExecFile, (file, _args, options) => {
        // This profile takes 8 seconds while the machine is under load.
        if (options.timeout < 8_000) throw timedOut(String(file));
        return "__T3CODE_ENV_PATH_START__\n/opt/tools/bin\n__T3CODE_ENV_PATH_END__\n";
      }),
      Effect.provide(NodeServices.layer),
    );

    // UpComputer: the known CLI directories of HOME follow the login shell PATH.
    assert.equal(
      env.PATH,
      `/opt/tools/bin:/usr/bin:/home/theo/.local/bin:/home/theo/.opencode/bin:/home/theo/.grok/bin`,
    );
  }),
);

it.effect("waits longer for only one hung login shell", () =>
  Effect.gen(function* () {
    const timeouts: Array<number> = [];
    const env: NodeJS.ProcessEnv = { SHELL: "/bin/zsh", HOME: "/home/theo", PATH: "/usr/bin" };

    yield* fixPath().pipe(
      Effect.provideService(HostProcess.Platform, "linux"),
      Effect.provideService(HostProcess.Environment, env),
      Effect.provideService(PosixShellProbeExecFile, (file, _args, options) => {
        timeouts.push(options.timeout);
        throw timedOut(String(file));
      }),
      Effect.provide(NodeServices.layer),
    );

    assert.equal(timeouts.filter((timeout) => timeout > 5_000).length, 1);
    // Host CLI dirs that exist on this machine follow, as the last-resort fallback.
    assert.isTrue(
      env.PATH?.startsWith(
        `/usr/bin:/home/theo/.local/bin:/home/theo/.opencode/bin:/home/theo/.grok/bin`,
      ),
    );
  }),
);

it.effect("replaces a Path-spelled Windows PATH instead of adding a second key", () =>
  Effect.gen(function* () {
    const env: NodeJS.ProcessEnv = { Path: "C:\\Windows" };

    yield* fixPath().pipe(
      Effect.provideService(HostProcess.Platform, "win32"),
      Effect.provideService(HostProcess.Environment, env),
      Effect.provideService(WindowsShellEnvironment, () => Effect.succeed({ PATH: "C:\\Tools" })),
      Effect.provideService(CommandAvailability, () => Effect.succeed(true)),
      Effect.provide(NodeServices.layer),
    );

    assert.deepEqual(env, { PATH: "C:\\Tools;C:\\Windows" });
  }),
);

it.effect("adds a directory an installer wrote to the registry after launch", () =>
  Effect.gen(function* () {
    const env: NodeJS.ProcessEnv = { Path: "C:\\Tools;C:\\Windows" };
    const installed = "C:\\Users\\me\\AppData\\Local\\cursor-agent";

    yield* refreshWindowsPath().pipe(
      Effect.provideService(HostProcess.Platform, "win32"),
      Effect.provideService(HostProcess.Environment, env),
      Effect.provideService(WindowsShellEnvironment, () =>
        Effect.succeed({ PATH: `C:\\Windows;${installed}` }),
      ),
    );

    assert.deepEqual(env, { PATH: `C:\\Tools;C:\\Windows;${installed}` });
  }),
);
