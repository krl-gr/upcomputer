import { assert, describe, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as TestClock from "effect/testing/TestClock";

import * as DesktopUpdates from "./DesktopUpdates.ts";
import { flushCallbacks, makeHarness } from "./updatesTestHarness.ts";

describe("DesktopUpdates install window", () => {
  it.effect.each([
    ["win32", false],
    ["darwin", true],
    ["linux", true],
  ] as const)("on %s installs with isSilent %s", ([platform, isSilent]) => {
    const harness = makeHarness({ platform, packageType: "deb\n" });
    return Effect.scoped(
      Effect.gen(function* () {
        const updates = yield* DesktopUpdates.DesktopUpdates;
        yield* updates.configure;
        harness.emit("update-downloaded", { version: "1.2.4" });
        yield* flushCallbacks;

        assert.isTrue((yield* updates.install).accepted);
        assert.deepEqual(harness.quitAndInstallOptions, [{ isSilent, isForceRunAfter: true }]);
      }),
    ).pipe(Effect.provide(Layer.merge(TestClock.layer(), harness.layer)));
  });
});

// Upstream offers the manual path only to its own feed; ours must get it too.
describe("DesktopUpdates extracted AppImage", () => {
  it.effect.each([
    ["krl-gr", "upcomputer", true],
    ["pingdotgg", "t3code", false],
  ] as const)("with the %s/%s feed checks for updates: %s", ([owner, repo, checks]) => {
    const harness = makeHarness({
      platform: "linux",
      extractedAppImage: true,
      env: { T3CODE_DESKTOP_MOCK_UPDATES: "false" },
      appUpdateYml: `provider: github\nowner: ${owner}\nrepo: ${repo}\n`,
    });
    return Effect.scoped(
      Effect.gen(function* () {
        const updates = yield* DesktopUpdates.DesktopUpdates;
        yield* updates.configure;
        assert.equal((yield* updates.check("menu")).checked, checks);
      }),
    ).pipe(Effect.provide(harness.layer));
  });
});
