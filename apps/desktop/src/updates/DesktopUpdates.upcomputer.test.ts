import { assert, describe, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Stream from "effect/Stream";
import * as TestClock from "effect/testing/TestClock";

import * as ElectronUpdater from "../electron/ElectronUpdater.ts";
import * as DesktopProductEvents from "../telemetry/DesktopProductEvents.ts";
import * as DesktopUpdates from "./DesktopUpdates.ts";
import { flushCallbacks, makeHarness } from "./updatesTestHarness.ts";

describe("DesktopUpdates install window", () => {
  it.effect.each([
    ["win32", false],
    ["darwin", true],
    ["linux", true],
  ] as const)("on %s installs with isSilent %s", ([platform, isSilent]) => {
    const harness = makeHarness({ platform, packageType: "deb\n", dpkgSearchFinds: true });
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

describe("DesktopUpdates usage data", () => {
  const reported = (
    options: Parameters<typeof makeHarness>[0],
    use: (
      updates: DesktopUpdates.DesktopUpdates["Service"],
      harness: ReturnType<typeof makeHarness>,
    ) => Effect.Effect<unknown>,
    harness = makeHarness(options),
  ) => {
    const events: Array<unknown> = [];
    const layerEvents = Layer.succeed(DesktopProductEvents.DesktopProductEvents, {
      record: (event) => Effect.sync(() => void events.push(event)),
      encoded: Stream.empty,
    });
    return Effect.gen(function* () {
      const updates = yield* DesktopUpdates.DesktopUpdates;
      yield* updates.configure;
      yield* use(updates, harness);
      return events;
    }).pipe(
      Effect.scoped,
      Effect.provide(Layer.merge(TestClock.layer(), Layer.provide(harness.layer, layerEvents))),
    );
  };
  const step = (result: string, more: object = {}) => ({
    event: "desktop.update",
    fromVersion: "1.2.3",
    toVersion: "1.2.4",
    result,
    ...more,
  });

  it.effect("reports an update found, downloaded and failing to install, each once", () =>
    Effect.gen(function* () {
      const events = yield* reported(
        {
          quitAndInstall: Effect.fail(
            new ElectronUpdater.ElectronUpdaterQuitAndInstallError({
              cause: new Error("EACCES: permission denied, rename '/Users/kim/Secret plan.app'"),
              channel: "latest",
              isSilent: true,
              isForceRunAfter: true,
            }),
          ),
        },
        (updates, harness) =>
          Effect.gen(function* () {
            for (const event of ["update-available", "update-available", "update-downloaded"]) {
              harness.emit(event, { version: "1.2.4" });
              yield* flushCallbacks;
            }
            yield* updates.install;
            yield* updates.install;
          }),
      );
      assert.deepEqual(events, [
        step("found"),
        step("downloaded"),
        step("failed", { stage: "install", reason: "permission" }),
      ]);
    }),
  );

  it.effect("reports a check that cannot reach the feed once per app session", () =>
    Effect.gen(function* () {
      const events = yield* reported(
        {
          checkForUpdates: Effect.fail(
            new ElectronUpdater.ElectronUpdaterCheckForUpdatesError({
              cause: new Error("getaddrinfo ENOTFOUND github.com"),
              channel: "latest",
            }),
          ),
        },
        (updates) => Effect.andThen(updates.check("menu"), updates.check("menu")),
      );
      assert.deepEqual(events, [
        {
          event: "desktop.update",
          fromVersion: "1.2.3",
          result: "failed",
          stage: "check",
          reason: "network",
        },
      ]);
    }),
  );

  it.effect.each([
    [
      { fromVersion: "1.2.2", targetVersion: "1.2.3" },
      [step("installed", { fromVersion: "1.2.2", toVersion: "1.2.3" })],
    ],
    [
      { fromVersion: "1.2.3", targetVersion: "1.2.4" },
      [step("failed", { stage: "install", reason: "not_applied" })],
    ],
    // Replaced by hand with a third version: neither outcome is known.
    [{ fromVersion: "1.2.1", targetVersion: "1.2.2" }, []],
    [
      { fromVersion: "Kim's build", targetVersion: "1.2.3" },
      [step("installed", { fromVersion: "other", toVersion: "1.2.3" })],
    ],
  ] as const)("after the installer ran, %o reports %o", ([installRecord, expected]) =>
    Effect.gen(function* () {
      const events = yield* reported(
        { installRecord: JSON.stringify(installRecord) },
        () => Effect.void,
      );
      assert.deepEqual(events, expected as unknown as Array<unknown>);
    }),
  );

  it.effect("counts an install that did not apply once, however often the app starts", () =>
    Effect.gen(function* () {
      const options = {
        installRecord: JSON.stringify({ fromVersion: "1.2.3", targetVersion: "1.2.4" }),
      };
      const harness = makeHarness(options);
      const start = () =>
        reported(
          options,
          (updates) =>
            Effect.map(updates.getState, (state) => assert.equal(state.notAppliedVersion, "1.2.4")),
          harness,
        );
      assert.lengthOf(yield* start(), 1);
      assert.deepEqual(yield* start(), []);
    }),
  );
});
