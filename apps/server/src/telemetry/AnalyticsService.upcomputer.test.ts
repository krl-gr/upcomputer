import * as NodeCrypto from "@effect/platform-node/NodeCrypto";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, it } from "@effect/vitest";
import type { ManagedPolicyDocument } from "@t3tools/contracts/managedPolicy";
import * as HostProcess from "@t3tools/shared/HostProcess";
import * as ConfigProvider from "effect/ConfigProvider";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";
import * as HttpClient from "effect/http/HttpClient";
import * as HttpClientResponse from "effect/http/HttpClientResponse";

import * as ServerConfig from "../config.ts";
import * as ManagedPolicy from "../policy/ManagedPolicy.ts";
import * as AnalyticsService from "./AnalyticsService.ts";
import { countryOnlyProperties } from "./country.ts";

const SentBatch = Schema.fromJsonString(
  Schema.Struct({
    batch: Schema.Array(
      Schema.Struct({
        event: Schema.String,
        distinct_id: Schema.String,
        properties: Schema.Struct({
          installId: Schema.optionalKey(Schema.String),
          model: Schema.optionalKey(Schema.String),
          rawModel: Schema.optionalKey(Schema.String),
          ttftMs: Schema.optionalKey(Schema.Number),
          expected: Schema.optionalKey(Schema.String),
          $ip: Schema.optionalKey(Schema.String),
          $geoip_disable: Schema.optionalKey(Schema.Boolean),
          $geoip_country_code: Schema.optionalKey(Schema.String),
        }),
      }),
    ),
  }),
);
type SentEvent = (typeof SentBatch.Type)["batch"][number];
const decodeSentBatch = Schema.decodeEffect(SentBatch);

const POLICY_OFF: ManagedPolicyDocument = {
  schemaVersion: 1,
  organization: "Example Corp",
  limits: { telemetry: false },
};

/** Runs `use` against a server whose state lives in `baseDir`, and returns every event it sent. */
const runServer = <A, E>(
  baseDir: string,
  use: (analytics: AnalyticsService.AnalyticsService["Service"]) => Effect.Effect<A, E>,
  options: {
    readonly envEnabled?: boolean;
    readonly policy?: ManagedPolicyDocument;
    readonly hostEnv?: NodeJS.ProcessEnv;
  } = {},
) =>
  Effect.gen(function* () {
    const sent: Array<SentEvent> = [];
    const client = HttpClient.make((request) =>
      Effect.gen(function* () {
        if (request.body._tag === "Uint8Array") {
          const body = yield* decodeSentBatch(new TextDecoder().decode(request.body.body)).pipe(
            Effect.orDie,
          );
          sent.push(...body.batch);
        }
        return HttpClientResponse.fromWeb(request, new Response(null, { status: 204 }));
      }),
    );
    const result = yield* Effect.flatMap(AnalyticsService.AnalyticsService, use).pipe(
      Effect.provide(
        AnalyticsService.layer.pipe(
          Layer.provideMerge(ServerConfig.ServerConfig.layerTest(process.cwd(), baseDir)),
          Layer.provide(
            ConfigProvider.layer(
              ConfigProvider.fromUnknown({
                T3CODE_TELEMETRY_ENABLED: options.envEnabled ?? true,
                T3CODE_POSTHOG_KEY: "phc_test_key",
                T3CODE_POSTHOG_HOST: "http://localhost",
              }),
            ),
          ),
          Layer.provide(
            Layer.mergeAll(
              Layer.succeed(HostProcess.Platform, "darwin"),
              Layer.succeed(HostProcess.Architecture, "arm64"),
              Layer.succeed(HttpClient.HttpClient, client),
              ManagedPolicy.layerTest(options.policy),
              options.hostEnv === undefined
                ? Layer.empty
                : Layer.succeed(HostProcess.Environment, options.hostEnv),
            ),
          ),
        ),
      ),
    );
    return { result, sent };
  });

const firstUse = (sent: ReadonlyArray<SentEvent>) =>
  sent.map(({ event }) => event).filter((event) => event.includes(".first_"));

const NEW_EVENTS = [
  "pairing.code_shown",
  "pairing.finished",
  "desktop.update",
  "server.update.settled",
  "composer.send_failed",
  "provider.turn.completed",
];

const tempBaseDir = Effect.flatMap(FileSystem.FileSystem, (fileSystem) =>
  fileSystem.makeTempDirectoryScoped({ prefix: "t3-telemetry-preference-" }),
);

it.layer(Layer.mergeAll(NodeServices.layer, NodeCrypto.layer))("telemetry preference", (it) => {
  it.effect("an environment opt-out or a policy wins over the setting", () =>
    Effect.gen(function* () {
      const baseDir = yield* tempBaseDir;
      const unlocked = yield* runServer(baseDir, (analytics) => analytics.preference);
      assert.deepEqual(unlocked.result, { enabled: true, lockedBy: null });

      const byEnvironment = yield* runServer(
        baseDir,
        (analytics) =>
          Effect.gen(function* () {
            const turnedOn = yield* analytics.setUserEnabled(true);
            yield* analytics.record("test.locked");
            yield* analytics.flush;
            return turnedOn;
          }),
        { envEnabled: false },
      );
      assert.deepEqual(byEnvironment.result, { enabled: false, lockedBy: "environment" });
      assert.deepEqual(byEnvironment.sent, []);

      const byPolicy = yield* runServer(baseDir, (analytics) => analytics.setUserEnabled(true), {
        policy: POLICY_OFF,
      });
      assert.deepEqual(byPolicy.result, { enabled: false, lockedBy: "policy" });
      assert.deepEqual(byPolicy.sent, []);

      // Both off: the organization's policy is the reason shown.
      const both = yield* runServer(baseDir, (analytics) => analytics.preference, {
        envEnabled: false,
        policy: POLICY_OFF,
      });
      assert.deepEqual(both.result, { enabled: false, lockedBy: "policy" });
    }),
  );

  it.effect("a cached opt-out the login shell no longer sets unlocks once the shell is read", () =>
    Effect.gen(function* () {
      const baseDir = yield* tempBaseDir;
      // The desktop starts the server from its shell-env cache, then the shell snapshot drops it.
      const env: NodeJS.ProcessEnv = {
        T3CODE_DESKTOP_SHELL_DISCOVERY_PENDING: "1",
        T3CODE_TELEMETRY_ENABLED: "false",
      };
      const { result, sent } = yield* runServer(
        baseDir,
        (analytics) =>
          Effect.gen(function* () {
            const pending = yield* analytics.preference;
            yield* analytics.record("test.pending");
            delete env.T3CODE_TELEMETRY_ENABLED;
            delete env.T3CODE_DESKTOP_SHELL_DISCOVERY_PENDING;
            const discovered = yield* analytics.preference;
            yield* analytics.record("test.discovered");
            yield* analytics.flush;
            return { pending, discovered };
          }),
        { envEnabled: false, hostEnv: env },
      );
      assert.deepEqual(result, {
        pending: { enabled: false, lockedBy: "environment" },
        discovered: { enabled: true, lockedBy: null },
      });
      // A launch that started opted out writes no identity, so it still sends nothing.
      assert.deepEqual(sent, []);
    }),
  );

  it.effect("turning it off drops buffered events and sends nothing, not even a notice", () =>
    Effect.gen(function* () {
      const baseDir = yield* tempBaseDir;
      const { result, sent } = yield* runServer(baseDir, (analytics) =>
        Effect.gen(function* () {
          yield* analytics.record("test.before_opt_out");
          const preference = yield* analytics.setUserEnabled(false);
          yield* analytics.record("test.after_opt_out");
          yield* analytics.recordMilestone("app.first_message_sent");
          yield* analytics.flush;
          return preference;
        }),
      );

      assert.deepEqual(result, { enabled: false, lockedBy: null });
      // server.started was buffered before the switch, so it goes too; the stop is not sent.
      assert.deepEqual(sent, []);
    }),
  );

  it.effect("the choice survives a restart, and turning it back on keeps the install id", () =>
    Effect.gen(function* () {
      const baseDir = yield* tempBaseDir;
      const first = yield* runServer(baseDir, (analytics) =>
        Effect.gen(function* () {
          yield* analytics.flush;
          yield* analytics.setUserEnabled(false);
        }),
      );
      const installId = first.sent[0]?.properties.installId;
      assert.isString(installId);

      const restarted = yield* runServer(baseDir, (analytics) =>
        Effect.gen(function* () {
          const preference = yield* analytics.preference;
          yield* analytics.record("test.while_off");
          yield* analytics.flush;
          const turnedOn = yield* analytics.setUserEnabled(true);
          yield* analytics.record("test.back_on");
          yield* analytics.flush;
          return { preference, turnedOn };
        }),
      );

      assert.deepEqual(restarted.result, {
        preference: { enabled: false, lockedBy: null },
        turnedOn: { enabled: true, lockedBy: null },
      });
      const backOn = restarted.sent.filter((event) => event.event === "test.back_on");
      assert.lengthOf(backOn, 1);
      assert.equal(backOn[0]?.properties.installId, installId);
      assert.equal(backOn[0]?.distinct_id, installId);
      assert.isFalse(restarted.sent.some((event) => event.event === "test.while_off"));
      assert.isFalse(restarted.sent.some((event) => event.event === "server.started"));
    }),
  );

  it.effect("every event withholds the address, and only the country says where it came from", () =>
    Effect.gen(function* () {
      const baseDir = yield* tempBaseDir;
      const { sent } = yield* runServer(baseDir, (analytics) =>
        Effect.gen(function* () {
          yield* analytics.record("agent.feedback", { kind: "bug" });
          yield* analytics.sendNow("survey sent", {});
          yield* analytics.flush;
        }),
      );
      const country = countryOnlyProperties().$geoip_country_code;
      assert.includeMembers(
        sent.map(({ event }) => event),
        ["server.started", "survey sent", "agent.feedback"],
      );
      for (const { event, properties } of sent) {
        assert.equal(properties.$ip, "127.0.0.1");
        assert.isTrue(properties.$geoip_disable);
        assert.equal(
          properties.$geoip_country_code,
          event === "agent.feedback" ? undefined : country,
        );
      }
    }),
  );

  it.effect("a server without the desktop app marks its first use once, under its own names", () =>
    Effect.gen(function* () {
      const baseDir = yield* tempBaseDir;
      const use = (analytics: AnalyticsService.AnalyticsService["Service"]) =>
        Effect.gen(function* () {
          yield* analytics.recordMilestone("app.first_message_sent");
          yield* analytics.recordMilestone("app.first_message_sent");
          yield* analytics.flush;
        });
      const first = yield* runServer(baseDir, use);
      const again = yield* runServer(baseDir, (analytics) =>
        Effect.andThen(use(analytics), analytics.recordMilestone("app.first_task_created")),
      );
      assert.deepEqual(firstUse(first.sent), ["server.first_launch", "server.first_message_sent"]);
      assert.deepEqual(firstUse(again.sent), ["server.first_task_created"]);

      // A server from before these marks has only its install id: its next message is not its first.
      const fileSystem = yield* FileSystem.FileSystem;
      yield* fileSystem.remove(`${baseDir}/userdata/telemetry-server-milestones`, {
        recursive: true,
      });
      const older = yield* runServer(baseDir, use);
      assert.include(
        older.sent.map(({ event }) => event),
        "server.started",
      );
      assert.deepEqual(firstUse(older.sent), []);
    }),
  );

  // Names the privacy page promises can be turned off. Their own tests cover what they carry.
  it.effect("no new event leaves while usage data is off, whichever way it was turned off", () =>
    Effect.gen(function* () {
      const recordAll = (analytics: AnalyticsService.AnalyticsService["Service"]) =>
        Effect.gen(function* () {
          for (const event of NEW_EVENTS) yield* analytics.record(event, { reason: "other" });
          yield* analytics.recordMilestone("app.first_bot_created", { via: "app" });
          yield* analytics.recordMilestone("app.first_artifact_created", { via: "agent" });
          yield* analytics.flush;
        });
      const on = yield* runServer(yield* tempBaseDir, recordAll);
      assert.includeMembers(
        on.sent.map(({ event }) => event),
        [...NEW_EVENTS, "server.first_bot_created", "server.first_artifact_created"],
      );

      const bySetting = yield* runServer(yield* tempBaseDir, (analytics) =>
        Effect.andThen(analytics.setUserEnabled(false), recordAll(analytics)),
      );
      const byEnvironment = yield* runServer(yield* tempBaseDir, recordAll, { envEnabled: false });
      const byDoNotTrack = yield* runServer(yield* tempBaseDir, recordAll, {
        hostEnv: { DO_NOT_TRACK: "1" },
      });
      const byPolicy = yield* runServer(yield* tempBaseDir, recordAll, { policy: POLICY_OFF });
      for (const { sent } of [bySetting, byEnvironment, byDoNotTrack, byPolicy]) {
        assert.deepEqual(sent, []);
      }
    }),
  );

  it.effect("upstream's Full events and fields never leave, and feedback links to no install", () =>
    Effect.gen(function* () {
      const baseDir = yield* tempBaseDir;
      const { sent } = yield* runServer(baseDir, (analytics) =>
        Effect.gen(function* () {
          assert.isFalse(
            yield* analytics.recordError({
              runtime: "server",
              source: "defect",
              errorTag: "TypeError",
            }),
          );
          assert.isFalse(yield* analytics.record("perf.signal", { kind: "event_loop_stall" }));
          yield* analytics.record("provider.turn.completed", {
            model: "custom:codex",
            rawModel: "acme-internal-model",
            ttftMs: 850,
          });
          yield* analytics.record("agent.feedback", {
            kind: "bug",
            expected: "text the user did not approve",
            userRequested: false,
          });
          yield* analytics.flush;
        }),
      );
      const turn = sent.find((event) => event.event === "provider.turn.completed");
      assert.equal(turn?.properties.model, "custom:codex");
      assert.equal(turn?.properties.ttftMs, 850);
      assert.isUndefined(turn?.properties.rawModel);
      const feedback = sent.find((event) => event.event === "agent.feedback");
      assert.isDefined(feedback);
      assert.isUndefined(feedback?.properties.installId);
      assert.isUndefined(feedback?.properties.expected);
      assert.notEqual(feedback?.distinct_id, turn?.distinct_id);
      assert.isFalse(sent.some((event) => event.event === "perf.signal"));
    }),
  );

  it.effect("upstream's tier choice works the same switch and never reaches Full", () =>
    Effect.gen(function* () {
      const baseDir = yield* tempBaseDir;
      const { result } = yield* runServer(baseDir, (analytics) =>
        Effect.gen(function* () {
          const initial = yield* analytics.status;
          const lowered = yield* analytics.setTier({ tier: "off" }).pipe(Effect.orDie);
          const preference = yield* analytics.preference;
          const synced = yield* analytics
            .setTier({ tier: "minimal", raise: true, source: "fleet_sync" })
            .pipe(Effect.orDie);
          const raised = yield* analytics.setTier({ tier: "full", raise: true }).pipe(Effect.orDie);
          return { initial, lowered, preference, synced, raised };
        }),
      );
      const on = { effectiveTier: "minimal", configuredTier: "minimal" } as const;
      const off = { effectiveTier: "off", configuredTier: "off" } as const;
      assert.deepEqual(result, {
        initial: on,
        lowered: off,
        preference: { enabled: false, lockedBy: null },
        synced: off,
        raised: on,
      });

      const locked = yield* runServer(
        baseDir,
        (analytics) => Effect.flip(analytics.setTier({ tier: "off" })),
        { policy: POLICY_OFF },
      );
      assert.equal(locked.result._tag, "TelemetryLockedError");
    }),
  );
});
