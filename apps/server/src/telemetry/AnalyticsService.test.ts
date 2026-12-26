import * as NodeHttpServer from "@effect/platform-node/NodeHttpServer";
import * as NodeCrypto from "@effect/platform-node/NodeCrypto";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, it } from "@effect/vitest";
import * as Clock from "effect/Clock";
import * as ConfigProvider from "effect/ConfigProvider";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Fiber from "effect/Fiber";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Path from "effect/Path";
import * as PlatformError from "effect/PlatformError";
import * as Queue from "effect/Queue";
import * as Schema from "effect/Schema";
import * as Scope from "effect/Scope";
import * as TestClock from "effect/testing/TestClock";
import * as HttpClient from "effect/http/HttpClient";
import * as HttpClientError from "effect/http/HttpClientError";
import * as HttpClientRequest from "effect/http/HttpClientRequest";
import * as HttpClientResponse from "effect/http/HttpClientResponse";
import * as HttpServer from "effect/http/HttpServer";
import * as HttpServerRequest from "effect/http/HttpServerRequest";
import * as HttpServerResponse from "effect/http/HttpServerResponse";
import * as HostProcess from "@t3tools/shared/HostProcess";

import {
  DESKTOP_SESSION_STATE_FILE,
  type DesktopSessionState,
} from "@t3tools/contracts/errorTelemetry";
import type { ManagedPolicyDocument } from "@t3tools/contracts/managedPolicy";

import * as ServerConfig from "../config.ts";
import * as ManagedPolicy from "../policy/ManagedPolicy.ts";
import { getTelemetryIdentity } from "./Identify.ts";
import * as AnalyticsService from "./AnalyticsService.ts";

interface RecordedBatchRequest {
  readonly path: string;
  readonly body: {
    readonly batch?: ReadonlyArray<{
      readonly event?: string;
      readonly properties?: {
        readonly index?: number;
        readonly clientType?: string;
        readonly serverOs?: string;
        readonly serverArch?: string;
        readonly serverAppVersion?: string;
        readonly serverMode?: string;
        readonly t3CodeVersion?: string;
        readonly wsl?: string;
        readonly serverWslDistro?: string;
      };
    }>;
  } | null;
}

interface RecordedBatchBody {
  readonly batch: ReadonlyArray<{
    readonly event?: string;
    readonly properties?: {
      readonly index?: number;
      readonly clientType?: string;
      readonly serverOs?: string;
      readonly serverArch?: string;
      readonly serverAppVersion?: string;
      readonly serverMode?: string;
      readonly t3CodeVersion?: string;
      readonly wsl?: string;
      readonly serverWslDistro?: string;
    };
  }>;
}

const SentBatch = Schema.fromJsonString(
  Schema.Struct({
    batch: Schema.Array(
      Schema.Struct({
        uuid: Schema.String,
        event: Schema.String,
        distinct_id: Schema.String,
        properties: Schema.Struct({
          telemetryChannel: Schema.String,
          installId: Schema.optionalKey(Schema.String),
          serverOs: Schema.optionalKey(Schema.String),
          ownerSource: Schema.optionalKey(Schema.String),
          observedBy: Schema.optionalKey(Schema.String),
          buildKind: Schema.optionalKey(Schema.String),
          sessionId: Schema.optionalKey(Schema.String),
          isInternal: Schema.optionalKey(Schema.Boolean),
          previousSessionId: Schema.optionalKey(Schema.String),
          previousVersion: Schema.optionalKey(Schema.String),
          uncleanStarts: Schema.optionalKey(Schema.Number),
        }),
      }),
    ),
  }),
);
const decodeSentBatch = Schema.decodeEffect(SentBatch);
type SentEvent = (typeof SentBatch.Type)["batch"][number];
type Respond = (
  request: HttpClientRequest.HttpClientRequest,
) => Effect.Effect<HttpClientResponse.HttpClientResponse, HttpClientError.HttpClientError>;

const respondWithStatus =
  (status: number): Respond =>
  (request) =>
    Effect.succeed(HttpClientResponse.fromWeb(request, new Response(null, { status })));

// With server.started these fill exactly one batch of 20.
const recordTwentyEvents = Effect.gen(function* () {
  const analytics = yield* AnalyticsService.AnalyticsService;
  for (let index = 0; index < 19; index += 1) {
    yield* analytics.record("test.retry", { index });
  }
});

const LIFECYCLE_EVENTS = new Set(["server.first_launch", "server.started", "server.stopped"]);
// The server reports its own start and stop around every run.
const withoutLifecycle = (batches: ReadonlyArray<ReadonlyArray<SentEvent>>) =>
  batches.flat().filter((event) => !LIFECYCLE_EVENTS.has(event.event));

const analyticsLayerWith = (
  client: HttpClient.HttpClient,
  policy?: ManagedPolicyDocument,
  telemetryEnv: { readonly T3CODE_TELEMETRY_ENABLED?: boolean } = {
    T3CODE_TELEMETRY_ENABLED: true,
  },
) =>
  AnalyticsService.layer.pipe(
    Layer.provideMerge(
      ServerConfig.ServerConfig.layerTest(process.cwd(), { prefix: "t3-telemetry-retry-" }),
    ),
    Layer.provide(
      ConfigProvider.layer(
        ConfigProvider.fromUnknown({
          ...telemetryEnv,
          T3CODE_TELEMETRY_KEY: "phc_test_key",
          T3CODE_TELEMETRY_HOST: "http://localhost",
        }),
      ),
    ),
    Layer.provide(
      Layer.mergeAll(
        Layer.succeed(HostProcess.Platform, "win32"),
        Layer.succeed(HostProcess.Architecture, "x64"),
        Layer.succeed(HttpClient.HttpClient, client),
        ManagedPolicy.layerTest(policy),
      ),
    ),
  );

/**
 * Runs `record` (20 events by default, with server.started), then lets `minutes` of background
 * flushes run against a client that answers every send with `respond`.
 * Returns the sent batches.
 */
const sendFor = (
  minutes: number,
  respond: Respond,
  record: Effect.Effect<
    void,
    never,
    AnalyticsService.AnalyticsService | Effect.Services<typeof getTelemetryIdentity>
  > = recordTwentyEvents,
  policy?: ManagedPolicyDocument,
  telemetryEnv?: Parameters<typeof analyticsLayerWith>[2],
) =>
  Effect.gen(function* () {
    const batches: Array<ReadonlyArray<SentEvent>> = [];
    const client = HttpClient.make((request) =>
      Effect.gen(function* () {
        if (request.body._tag === "Uint8Array") {
          const body = yield* decodeSentBatch(new TextDecoder().decode(request.body.body)).pipe(
            Effect.orDie,
          );
          batches.push(body.batch);
        }
        return yield* respond(request);
      }),
    );
    const runtimeLayer = analyticsLayerWith(client, policy, telemetryEnv);

    yield* Effect.gen(function* () {
      yield* record;
      for (let second = 0; second < minutes * 60; second += 1) {
        yield* TestClock.adjust("1 second");
      }
    }).pipe(Effect.provide(runtimeLayer));
    return batches;
  });

const DesktopEvents = Schema.fromJsonString(
  Schema.Struct({
    batch: Schema.Array(
      Schema.Struct({
        uuid: Schema.String,
        event: Schema.String,
        distinct_id: Schema.String,
        properties: Schema.Record(Schema.String, Schema.Unknown),
        timestamp: Schema.optionalKey(Schema.String),
      }),
    ),
  }),
);
type DesktopEvent = (typeof DesktopEvents.Type)["batch"][number];
const decodeDesktopEvents = Schema.decodeEffect(DesktopEvents);

const layerAcceptClient = (events: Array<DesktopEvent>) =>
  Layer.succeed(
    HttpClient.HttpClient,
    HttpClient.make((request) =>
      Effect.gen(function* () {
        if (request.body._tag === "Uint8Array") {
          const body = yield* decodeDesktopEvents(new TextDecoder().decode(request.body.body)).pipe(
            Effect.orDie,
          );
          events.push(...body.batch);
        }
        return HttpClientResponse.fromWeb(request, new Response("{}"));
      }),
    ),
  );

/** One server run in desktop mode on a fixed state directory, until its scope closes. */
const runDesktopServer = (
  baseDir: string,
  events: Array<DesktopEvent>,
  use: (analytics: AnalyticsService.AnalyticsService["Service"]) => Effect.Effect<void>,
  desktopEnv: Readonly<Record<string, string>> = {},
) =>
  Effect.flatMap(AnalyticsService.AnalyticsService, use).pipe(
    Effect.provide(
      AnalyticsService.layer.pipe(
        Layer.provide(
          Layer.effect(
            ServerConfig.ServerConfig,
            Effect.map(ServerConfig.ServerConfig, (config) =>
              ServerConfig.ServerConfig.of({ ...config, mode: "desktop" }),
            ),
          ).pipe(Layer.provide(ServerConfig.ServerConfig.layerTest(process.cwd(), baseDir))),
        ),
        Layer.provide(
          ConfigProvider.layer(
            ConfigProvider.fromUnknown({
              T3CODE_TELEMETRY_ENABLED: true,
              T3CODE_TELEMETRY_KEY: "phc_test_key",
              T3CODE_TELEMETRY_HOST: "http://localhost",
              ...desktopEnv,
            }),
          ),
        ),
        Layer.provide(
          Layer.mergeAll(
            Layer.succeed(HostProcess.Platform, "darwin"),
            Layer.succeed(HostProcess.Architecture, "arm64"),
            layerAcceptClient(events),
            ManagedPolicy.layerTest(),
          ),
        ),
      ),
    ),
  );

it.layer(Layer.mergeAll(NodeServices.layer, NodeCrypto.layer))("AnalyticsService test", (it) => {
  it.effect("waits for desktop shell consent and honors a late telemetry opt-out", () =>
    Effect.gen(function* () {
      const env: NodeJS.ProcessEnv = { T3CODE_DESKTOP_SHELL_DISCOVERY_PENDING: "1" };
      const batches = yield* sendFor(
        0,
        respondWithStatus(204),
        Effect.gen(function* () {
          const analytics = yield* AnalyticsService.AnalyticsService;
          yield* analytics.record("test.before-discovery");
          yield* analytics.flush;
          env.T3CODE_TELEMETRY_ENABLED = "false";
          delete env.T3CODE_DESKTOP_SHELL_DISCOVERY_PENDING;
          yield* analytics.record("test.opted-out");
          yield* analytics.flush;
          env.T3CODE_TELEMETRY_ENABLED = "true";
          yield* analytics.record("test.allowed");
          yield* analytics.flush;
        }),
      ).pipe(Effect.provideService(HostProcess.Environment, env));
      assert.deepEqual(
        withoutLifecycle(batches).map((event) => event.event),
        ["test.allowed"],
      );
    }),
  );

  it.effect("sends nothing while DO_NOT_TRACK is set", () =>
    Effect.gen(function* () {
      const env: NodeJS.ProcessEnv = {};
      const batches = yield* sendFor(
        0,
        respondWithStatus(204),
        Effect.gen(function* () {
          const analytics = yield* AnalyticsService.AnalyticsService;
          yield* analytics.record("test.allowed");
          yield* analytics.flush;
          env.DO_NOT_TRACK = "1";
          yield* analytics.record("test.do-not-track");
          yield* analytics.flush;
        }),
      ).pipe(Effect.provideService(HostProcess.Environment, env));
      assert.deepEqual(
        withoutLifecycle(batches).map((event) => event.event),
        ["test.allowed"],
      );
      assert.notInclude(
        batches.flat().map((event) => event.event),
        "server.stopped",
      );

      // UpComputer: like an environment opt-out at startup, it holds for the whole run, and the
      // install writes no identity.
      const startEnv: NodeJS.ProcessEnv = { DO_NOT_TRACK: "1" };
      const fromStart = yield* sendFor(
        0,
        respondWithStatus(204),
        Effect.gen(function* () {
          const analytics = yield* AnalyticsService.AnalyticsService;
          yield* analytics.record("test.do-not-track");
          yield* analytics.flush;
          startEnv.DO_NOT_TRACK = "0";
          yield* analytics.record("test.after-clearing");
          yield* analytics.flush;
        }),
      ).pipe(Effect.provideService(HostProcess.Environment, startEnv));
      assert.deepEqual(fromStart, []);
    }),
  );

  it.effect("sends an anonymous event under its own id and without the install id", () =>
    Effect.gen(function* () {
      const batches = yield* sendFor(
        0,
        respondWithStatus(204),
        Effect.gen(function* () {
          const analytics = yield* AnalyticsService.AnalyticsService;
          yield* analytics.record("test.linked");
          yield* analytics.record("test.anonymous", {}, { anonymous: true });
          yield* analytics.flush;
        }),
      );
      const sent = batches
        .map((batch) => batch.filter((event) => !LIFECYCLE_EVENTS.has(event.event)))
        .filter((batch) => batch.length > 0);
      assert.equal(sent.length, 2);
      const [linked, anonymous] = sent.map(([event]) => event);
      assert.equal(linked?.event, "test.linked");
      // It goes out alone, not next to the lifecycle events.
      assert.deepEqual(
        batches
          .find((batch) => batch.some((event) => event.event === "test.anonymous"))
          ?.map((event) => event.event),
        ["test.anonymous"],
      );

      assert.isDefined(linked?.properties.installId);
      assert.isDefined(linked?.properties.serverOs);
      assert.equal(anonymous?.distinct_id, anonymous?.uuid);
      assert.notEqual(anonymous?.distinct_id, linked?.distinct_id);
      assert.isUndefined(anonymous?.properties.installId);
      assert.isUndefined(anonymous?.properties.serverOs);
    }),
  );

  it.effect(
    "sends nothing when a managed policy turns telemetry off, despite the environment",
    () =>
      Effect.gen(function* () {
        const policy = { schemaVersion: 1, organization: "Example Corp" } as const;
        const allowed = yield* sendFor(1, respondWithStatus(204), recordTwentyEvents, {
          ...policy,
          limits: { telemetry: true },
        });
        assert.equal(withoutLifecycle(allowed).length, 19);
        const denied = yield* sendFor(1, respondWithStatus(204), recordTwentyEvents, {
          ...policy,
          limits: { telemetry: false },
        });
        assert.deepEqual(denied, []);
      }),
  );

  it.effect("shutdown stops waiting for a telemetry endpoint that never answers", () =>
    Effect.gen(function* () {
      const scope = yield* Scope.make();
      const context = yield* Layer.buildWithScope(
        analyticsLayerWith(HttpClient.make(() => Effect.never)),
        scope,
      );
      yield* recordTwentyEvents.pipe(Effect.provide(context));

      const shutdown = yield* Scope.close(scope, Exit.void).pipe(Effect.forkChild);
      yield* TestClock.adjust("1 second");
      yield* Fiber.join(shutdown);
    }),
  );

  it.effect("flush drains all buffered events across multiple batches", () =>
    Effect.gen(function* () {
      const capturedRequests: Array<RecordedBatchRequest> = [];
      const layerServerConfig = ServerConfig.ServerConfig.layerTest(process.cwd(), {
        prefix: "t3-telemetry-base-",
      });

      const layerTelemetry = AnalyticsService.layer.pipe(Layer.provideMerge(layerServerConfig));
      const layerConfig = ConfigProvider.layer(
        ConfigProvider.fromUnknown({
          T3CODE_TELEMETRY_ENABLED: true,
          T3CODE_TELEMETRY_KEY: "phc_test_key",
          T3CODE_TELEMETRY_HOST: "http://localhost",
          T3CODE_TELEMETRY_FLUSH_BATCH_SIZE: 20,
          // A name its user chose; only the family may leave the machine.
          WSL_DISTRO_NAME: "Acme-Client-Secret-Ubuntu",
        }),
      );
      const layerBatchServer = HttpServer.serve(
        Effect.gen(function* () {
          const request = yield* HttpServerRequest.HttpServerRequest;
          if (request.method !== "POST") {
            return HttpServerResponse.empty({ status: 404 });
          }

          const payload = yield* request.json.pipe(
            Effect.map((body) => body as RecordedBatchRequest["body"]),
            Effect.orElseSucceed(() => null),
          );

          capturedRequests.push({ path: request.url, body: payload });

          return HttpServerResponse.jsonUnsafe({});
        }),
      );
      const layerRuntime = layerTelemetry.pipe(
        Layer.provide(layerConfig),
        Layer.provide(
          Layer.mergeAll(
            Layer.succeed(HostProcess.Platform, "linux"),
            Layer.succeed(HostProcess.Architecture, "arm64"),
            ManagedPolicy.layerTest(),
          ),
        ),
        Layer.provideMerge(NodeHttpServer.layerTest),
      );

      yield* Effect.gen(function* () {
        yield* Layer.launch(layerBatchServer).pipe(Effect.forkScoped);
        const { distinctId } = yield* getTelemetryIdentity;
        assert.equal(distinctId !== null, true);
        const analytics = yield* AnalyticsService.AnalyticsService;

        for (let index = 0; index < 45; index += 1) {
          yield* analytics.record("test.flush.drain", { index });
        }

        yield* analytics.flush;
      }).pipe(Effect.provide(layerRuntime));

      // The shutdown flush sends server.stopped on its own afterwards.
      const batchRequests = capturedRequests.filter(
        (request): request is RecordedBatchRequest & { readonly body: RecordedBatchBody } =>
          Array.isArray(request.body?.batch) &&
          request.body.batch.some((event) => event.event === "test.flush.drain"),
      );
      assert.equal(batchRequests.length, 3);
      assert.equal(
        batchRequests.every(
          (request) => request.path.endsWith("/batch/") || request.path.endsWith("/batch"),
        ),
        true,
      );
      const deliveredIndexes = batchRequests.flatMap((request) =>
        request.body.batch
          .filter((event) => event.event === "test.flush.drain")
          .map((event) => event.properties?.index)
          .filter((index): index is number => typeof index === "number"),
      );

      const sorted = deliveredIndexes.toSorted((a, b) => a - b);
      assert.equal(sorted.length, 45);
      assert.deepEqual(
        sorted,
        Array.from({ length: 45 }, (_, index) => index),
      );
      assert.equal(
        batchRequests.every((request) =>
          request.body.batch.every((event) => event.properties?.clientType === "cli-web-client"),
        ),
        true,
      );
      assert.equal(
        batchRequests.every((request) =>
          request.body.batch.every(
            (event) =>
              event.properties?.serverOs === "Linux" &&
              event.properties.serverArch === "arm64" &&
              event.properties.serverAppVersion === event.properties.t3CodeVersion &&
              event.properties.serverMode === "web" &&
              event.properties.wsl === "other" &&
              event.properties.serverWslDistro === "other",
          ),
        ),
        true,
      );
      assert.equal(JSON.stringify(batchRequests).includes("Acme-Client-Secret-Ubuntu"), false);
    }),
  );

  it.effect("reports a desktop install's first launch, milestones and run length once", () =>
    Effect.gen(function* () {
      const fileSystem = yield* FileSystem.FileSystem;
      const baseDir = yield* fileSystem.makeTempDirectoryScoped({
        prefix: "t3-telemetry-first-launch-",
      });
      const events: Array<DesktopEvent> = [];

      yield* runDesktopServer(baseDir, events, (analytics) =>
        Effect.gen(function* () {
          yield* analytics.recordMilestone("app.first_thread_created");
          yield* analytics.recordMilestone("app.first_thread_created");
          yield* analytics.recordMilestone("app.first_task_created", { via: "agent" });
          yield* analytics.recordMilestone("app.first_task_created", { via: "app" });
          yield* TestClock.adjust("90 seconds");
        }),
      );
      const firstRun = events.splice(0);
      yield* runDesktopServer(baseDir, events, (analytics) =>
        analytics.recordMilestone("app.first_thread_created"),
      );

      assert.deepEqual(
        firstRun.map((event) => event.event),
        [
          "server.started",
          "app.first_launch",
          "app.first_thread_created",
          "app.first_task_created",
          "server.stopped",
        ],
      );
      assert.equal(firstRun[3]?.properties.via, "agent");
      assert.equal(firstRun.at(-1)?.properties.uptimeMs, 90_000);
      assert.equal(new Set(firstRun.map((event) => event.distinct_id)).size, 1);
      assert.deepEqual(
        events.map((event) => event.event),
        ["server.started", "server.stopped"],
      );
      assert.equal(events[0]?.distinct_id, firstRun[0]?.distinct_id);
    }),
  );

  it.effect("records first typing once per install, across windows and restarts", () =>
    Effect.gen(function* () {
      const fileSystem = yield* FileSystem.FileSystem;
      const baseDir = yield* fileSystem.makeTempDirectoryScoped({
        prefix: "t3-telemetry-first-typed-",
      });
      const events: Array<DesktopEvent> = [];
      const typed = (
        analytics: AnalyticsService.AnalyticsService["Service"],
        originProps: { readonly surface: string },
      ) =>
        AnalyticsService.recordClientEvent(
          analytics,
          { event: "app.first_message_typed", ageMs: 0 },
          originProps,
          true,
        );
      const typedInTwoWindows = (analytics: AnalyticsService.AnalyticsService["Service"]) =>
        Effect.all(
          [typed(analytics, { surface: "desktop" }), typed(analytics, { surface: "web" })],
          { concurrency: "unbounded", discard: true },
        );

      yield* runDesktopServer(baseDir, events, typedInTwoWindows);
      yield* runDesktopServer(baseDir, events, typedInTwoWindows);

      assert.lengthOf(
        events.filter((event) => event.event === "app.first_message_typed"),
        1,
      );
    }),
  );

  it.effect(
    "sends no typing or failed send while opted out, and keeps first typing for later",
    () =>
      Effect.gen(function* () {
        const fileSystem = yield* FileSystem.FileSystem;
        const baseDir = yield* fileSystem.makeTempDirectoryScoped({
          prefix: "t3-telemetry-typed-opt-out-",
        });
        const events: Array<DesktopEvent> = [];
        const report = (analytics: AnalyticsService.AnalyticsService["Service"]) =>
          Effect.forEach(
            [
              { event: "app.first_message_typed", ageMs: 0 },
              { event: "composer.send_failed", reason: "no_agent", ageMs: 0 },
            ] as const,
            (event) => AnalyticsService.recordClientEvent(analytics, event, {}, true),
            { discard: true },
          );
        const names = () =>
          events.map((event) => event.event).filter((name) => /typed|send_failed/.test(name));

        yield* runDesktopServer(baseDir, events, (analytics) =>
          analytics.setUserEnabled(false).pipe(
            Effect.orDie,
            Effect.andThen(() => report(analytics)),
          ),
        );
        assert.deepEqual(names(), []);

        yield* runDesktopServer(baseDir, events, (analytics) =>
          analytics.setUserEnabled(true).pipe(Effect.orDie, Effect.asVoid),
        );
        yield* runDesktopServer(baseDir, events, report);
        assert.deepEqual(names(), ["app.first_message_typed", "composer.send_failed"]);
      }),
  );

  it.effect("drops what a client held from before the last opt-in or this start", () =>
    Effect.gen(function* () {
      const fileSystem = yield* FileSystem.FileSystem;
      const baseDir = yield* fileSystem.makeTempDirectoryScoped({
        prefix: "t3-telemetry-held-events-",
      });
      const events: Array<DesktopEvent> = [];
      const report = (analytics: AnalyticsService.AnalyticsService["Service"], ageMs: number) =>
        Effect.forEach(
          [
            { event: "app.first_message_typed", ageMs },
            { event: "composer.send_failed", reason: "not_connected", ageMs },
          ] as const,
          (event) => AnalyticsService.recordClientEvent(analytics, event, {}, true),
          { discard: true },
        );
      yield* runDesktopServer(baseDir, events, (analytics) =>
        Effect.gen(function* () {
          yield* TestClock.adjust("1 minute");
          // Held since before this server started, when it could have been opted out.
          yield* report(analytics, 61_000);
          yield* analytics.setUserEnabled(false);
          yield* TestClock.adjust("1 minute");
          // Another window opts back in; this one reconnects ten seconds later.
          yield* analytics.setUserEnabled(true);
          yield* TestClock.adjust("10 seconds");
          yield* report(analytics, 10_001);
          yield* analytics.record("test.boundary");
          yield* report(analytics, 9_999);
        }).pipe(Effect.orDie),
      );
      const held = events.filter((event) => /typed|send_failed|boundary/.test(event.event));
      assert.deepEqual(
        held.map((event) => event.event),
        ["test.boundary", "app.first_message_typed", "composer.send_failed"],
      );
      assert.notProperty(held[2]!.properties, "ageMs");
    }),
  );

  it.effect("dates a held event when it happened, also after the clock was set back", () =>
    Effect.gen(function* () {
      const fileSystem = yield* FileSystem.FileSystem;
      const baseDir = yield* fileSystem.makeTempDirectoryScoped({
        prefix: "t3-telemetry-held-dates-",
      });
      const events: Array<DesktopEvent> = [];
      yield* TestClock.setTime(Date.UTC(2026, 0, 1, 12));
      yield* runDesktopServer(baseDir, events, (analytics) =>
        Effect.gen(function* () {
          yield* TestClock.adjust("1 minute");
          yield* TestClock.setTime(Date.UTC(2026, 0, 1, 11));
          for (const event of [
            { event: "app.first_message_typed", ageMs: 20_000 },
            { event: "composer.send_failed", reason: "not_connected", ageMs: 5_000 },
          ] as const) {
            yield* AnalyticsService.recordClientEvent(analytics, event, {}, true);
          }
        }),
      );
      assert.deepEqual(
        events
          .filter((event) => /typed|send_failed/.test(event.event))
          .map((event) => [event.event, event.timestamp]),
        [
          ["app.first_message_typed", "2026-01-01T10:59:40.000Z"],
          ["composer.send_failed", "2026-01-01T10:59:55.000Z"],
        ],
      );
    }),
  );

  it.effect("a visitor who may not send messages does not use up the first typing", () =>
    Effect.gen(function* () {
      const fileSystem = yield* FileSystem.FileSystem;
      const baseDir = yield* fileSystem.makeTempDirectoryScoped({
        prefix: "t3-telemetry-read-only-",
      });
      const events: Array<DesktopEvent> = [];
      yield* runDesktopServer(baseDir, events, (analytics) =>
        Effect.gen(function* () {
          const typed = { event: "app.first_message_typed", ageMs: 0 } as const;
          const failed = {
            event: "composer.send_failed",
            reason: "not_allowed",
            ageMs: 0,
          } as const;
          yield* AnalyticsService.recordClientEvent(analytics, typed, { surface: "web" }, false);
          yield* AnalyticsService.recordClientEvent(analytics, failed, { surface: "web" }, false);
          yield* AnalyticsService.recordClientEvent(analytics, typed, { surface: "desktop" }, true);
        }),
      );
      assert.deepEqual(
        events
          .filter((event) => /typed|send_failed/.test(event.event))
          .map((event) => [event.event, event.properties.surface]),
        [["app.first_message_typed", "desktop"]],
      );
    }),
  );

  it.effect("tells an app launch from a backend restart and tags the desktop build", () =>
    Effect.gen(function* () {
      const fileSystem = yield* FileSystem.FileSystem;
      const baseDir = yield* fileSystem.makeTempDirectoryScoped({
        prefix: "t3-telemetry-launch-",
      });
      const events: Array<DesktopEvent> = [];
      const desktop = {
        T3CODE_DESKTOP_VERSION: "0.0.35",
        T3CODE_DESKTOP_RELEASE_CHANNEL: "latest",
      };

      yield* runDesktopServer(baseDir, events, () => Effect.void, {
        ...desktop,
        T3CODE_DESKTOP_STARTUP: "launch",
      });
      const launch = events.splice(0);
      yield* runDesktopServer(baseDir, events, () => Effect.void, {
        ...desktop,
        T3CODE_DESKTOP_STARTUP: "restart",
      });

      assert.deepEqual(
        launch.map((event) => event.event),
        ["server.started", "app.first_launch", "app.launched", "server.stopped"],
      );
      assert.equal(launch[0]?.properties.startupContext, "launch");
      assert.isTrue(
        launch.every(
          (event) =>
            event.properties.desktopVersion === "0.0.35" &&
            event.properties.releaseChannel === "latest",
        ),
      );
      assert.deepEqual(
        events.map((event) => [event.event, event.properties.startupContext]),
        [
          ["server.started", "restart"],
          ["server.stopped", undefined],
        ],
      );
    }),
  );

  it.effect("tags events with the desktop build kind and one session per app launch", () =>
    Effect.gen(function* () {
      const fileSystem = yield* FileSystem.FileSystem;
      const baseDir = yield* fileSystem.makeTempDirectoryScoped({
        prefix: "t3-telemetry-session-",
      });
      const events: Array<SentEvent> = [];
      const desktop = {
        T3CODE_DESKTOP_BUILD_KIND: "localtest",
        T3CODE_DESKTOP_SESSION_ID: "6f1c2a8e-3b4d-4e5f-8a9b-0c1d2e3f4a5b",
      };

      yield* runDesktopServer(baseDir, events, () => Effect.void, {
        ...desktop,
        T3CODE_DESKTOP_STARTUP: "launch",
      });
      yield* runDesktopServer(baseDir, events, () => Effect.void, {
        ...desktop,
        T3CODE_DESKTOP_STARTUP: "restart",
      });
      assert.isTrue(
        events.every(
          (event) =>
            event.properties.buildKind === "localtest" &&
            event.properties.sessionId === desktop.T3CODE_DESKTOP_SESSION_ID &&
            event.properties.isInternal === false,
        ),
      );

      // Without the desktop app's values the server classifies itself and starts a session.
      const standalone: Array<SentEvent> = [];
      yield* runDesktopServer(baseDir, standalone, () => Effect.void);
      yield* runDesktopServer(baseDir, standalone, () => Effect.void, {
        T3CODE_DESKTOP_SESSION_ID: "not-a-uuid",
      });
      // Tests run the server from source, which is a dev build.
      assert.isTrue(standalone.every((event) => event.properties.buildKind === "dev"));
      const sessions = new Set(standalone.map((event) => event.properties.sessionId));
      assert.equal(sessions.size, 2);
      assert.isTrue(
        [...sessions].every(
          (id) => typeof id === "string" && /^[0-9a-f-]{36}$/.test(id) && id !== "not-a-uuid",
        ),
      );
    }),
  );

  it.effect("marks events from an internal device while its marker file exists", () =>
    Effect.gen(function* () {
      const fileSystem = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const baseDir = yield* fileSystem.makeTempDirectoryScoped({
        prefix: "t3-telemetry-internal-",
      });
      const marker = path.join(baseDir, "userdata", "telemetry-internal-device");
      const events: Array<SentEvent> = [];

      yield* runDesktopServer(baseDir, events, (analytics) =>
        Effect.gen(function* () {
          assert.isFalse(yield* analytics.internalDevice);
          yield* analytics.record("before");
          yield* analytics.flush;
          assert.isTrue(yield* analytics.setInternalDevice(true).pipe(Effect.orDie));
          assert.isTrue(yield* fileSystem.exists(marker).pipe(Effect.orDie));
          yield* analytics.record("internal");
          yield* analytics.flush;
        }),
      );
      const firstRun = events.splice(0);
      // The marker outlives the server, as it does an app update.
      yield* runDesktopServer(baseDir, events, (analytics) =>
        Effect.gen(function* () {
          assert.isTrue(yield* analytics.internalDevice);
          assert.isFalse(yield* analytics.setInternalDevice(false).pipe(Effect.orDie));
          yield* analytics.record("after");
        }),
      );

      const isInternal = (sent: ReadonlyArray<SentEvent>, name: string) =>
        sent.find((event) => event.event === name)?.properties.isInternal;
      assert.equal(isInternal(firstRun, "before"), false);
      assert.equal(isInternal(firstRun, "internal"), true);
      assert.equal(isInternal(events, "server.started"), true);
      assert.equal(isInternal(events, "after"), false);
      assert.isFalse(yield* fileSystem.exists(marker));
    }),
  );

  it.effect("reports an unclean exit on the next start, with the session that crashed", () =>
    Effect.gen(function* () {
      const fileSystem = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const baseDir = yield* fileSystem.makeTempDirectoryScoped({
        prefix: "t3-telemetry-unclean-",
      });
      const marker = path.join(baseDir, "userdata", "telemetry-session");
      const events: Array<SentEvent> = [];

      yield* runDesktopServer(baseDir, events, () =>
        Effect.gen(function* () {
          assert.isTrue(yield* fileSystem.exists(marker));
        }).pipe(Effect.orDie),
      );
      // A clean stop removes the marker, so the next start is not unclean.
      assert.isFalse(yield* fileSystem.exists(marker));
      yield* runDesktopServer(baseDir, events, () => Effect.void);
      assert.isFalse(events.some((event) => event.event === "app.unclean_exit"));

      // What a process that died leaves behind.
      const crashedSessionId = "1d2c3b4a-5e6f-4a8b-9c0d-1e2f3a4b5c6d";
      yield* fileSystem.writeFileString(
        marker,
        JSON.stringify({
          sessionId: crashedSessionId,
          version: "0.0.36",
          uncleanStarts: 0,
          windowStartedAtMs: 0,
        }),
      );
      events.splice(0);
      yield* runDesktopServer(baseDir, events, () => Effect.void);
      const unclean = events.filter((event) => event.event === "app.unclean_exit");
      assert.deepEqual(
        unclean.map(({ properties: { previousSessionId, previousVersion, uncleanStarts } }) => ({
          previousSessionId,
          previousVersion,
          uncleanStarts,
        })),
        [{ previousSessionId: crashedSessionId, previousVersion: "0.0.36", uncleanStarts: 1 }],
      );
      assert.notEqual(unclean[0]?.properties.sessionId, crashedSessionId);

      // A marker that cannot be read still means the last start did not stop.
      yield* fileSystem.writeFileString(marker, "{not json");
      events.splice(0);
      yield* runDesktopServer(baseDir, events, () => Effect.void);
      assert.deepEqual(
        events
          .filter((event) => event.event === "app.unclean_exit")
          .map(({ properties: { previousSessionId, uncleanStarts } }) => ({
            previousSessionId,
            uncleanStarts,
          })),
        [{ previousSessionId: undefined, uncleanStarts: 1 }],
      );
    }),
  );

  it.effect("reports a marker it cannot replace or remove under one event id", () =>
    Effect.gen(function* () {
      const fileSystem = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const baseDir = yield* fileSystem.makeTempDirectoryScoped({ prefix: "t3-telemetry-lock-" });
      const marker = path.join(baseDir, "userdata", "telemetry-session");
      const crashedSessionId = "2a3b4c5d-6e7f-4a8b-9c0d-1e2f3a4b5c6d";
      yield* fileSystem.makeDirectory(path.dirname(marker), { recursive: true });
      yield* fileSystem.writeFileString(
        marker,
        JSON.stringify({
          sessionId: crashedSessionId,
          version: "0.0.38",
          startedAtMs: 1_000,
          reportId: "0b1c2d3e-4f5a-4b6c-8d7e-9f0a1b2c3d4e",
          uncleanStarts: 0,
          windowStartedAtMs: 0,
        }),
      );
      // What antivirus holding the marker open looks like to Node on Windows.
      const markerAttempts = yield* Queue.unbounded<string>();
      const busy = (method: string) =>
        Queue.offer(markerAttempts, method).pipe(
          Effect.andThen(
            Effect.fail(
              PlatformError.systemError({
                _tag: "Busy",
                module: "FileSystem",
                method,
                pathOrDescriptor: marker,
                cause: Object.assign(new Error(`EBUSY: resource busy or locked, ${marker}`), {
                  code: "EBUSY",
                }),
              }),
            ),
          ),
        );
      const lockedMarker = Layer.effect(
        FileSystem.FileSystem,
        Effect.map(FileSystem.FileSystem, (real) =>
          FileSystem.FileSystem.of({
            ...real,
            writeFileString: (target, data, options) =>
              target === marker ? busy("writeFile") : real.writeFileString(target, data, options),
            remove: (target, options) =>
              target === marker ? busy("remove") : real.remove(target, options),
          }),
        ),
      );
      const runLocked = (events: Array<DesktopEvent>) =>
        Effect.gen(function* () {
          const run = yield* runDesktopServer(baseDir, events, () => Effect.void).pipe(
            Effect.provide(lockedMarker),
            Effect.forkChild,
          );
          // The start's write and the stop's remove each try four times, then say why.
          const attempts: Array<string> = [];
          for (let attempt = 0; attempt < 8; attempt += 1) {
            attempts.push(yield* Queue.take(markerAttempts));
            yield* TestClock.adjust("100 millis");
          }
          yield* Fiber.join(run);
          assert.deepEqual(attempts, [
            ...Array.from({ length: 4 }, () => "writeFile"),
            ...Array.from({ length: 4 }, () => "remove"),
          ]);
          assert.equal(yield* Queue.size(markerAttempts), 0);
        });

      const first: Array<DesktopEvent> = [];
      yield* runLocked(first);
      assert.deepEqual(
        first
          .filter((event) => LIFECYCLE_EVENTS.has(event.event))
          .map((event) => [event.event, event.properties.sessionMarkerError]),
        [
          ["server.started", "EBUSY"],
          ["server.stopped", "EBUSY"],
        ],
      );
      // The error code is all it carries; the path stays on the machine.
      assert.notInclude(JSON.stringify(first), baseDir);

      const second: Array<DesktopEvent> = [];
      yield* runLocked(second);
      const reports = [...first, ...second].filter((event) => event.event === "app.unclean_exit");
      assert.equal(reports.length, 2);
      const [report, again] = reports;
      // The same exit keeps its id and time, so PostHog stores it once.
      assert.equal(report?.uuid, "0b1c2d3e-4f5a-4b6c-8d7e-9f0a1b2c3d4e");
      assert.equal(again?.uuid, report?.uuid);
      assert.equal(report?.timestamp, "1970-01-01T00:00:01.000Z");
      assert.equal(again?.timestamp, report?.timestamp);
      assert.equal(report?.properties.previousSessionId, crashedSessionId);
    }),
  );

  it.effect("gives each marker its own report id and the time its session started", () =>
    Effect.gen(function* () {
      const fileSystem = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const baseDir = yield* fileSystem.makeTempDirectoryScoped({ prefix: "t3-telemetry-id-" });
      const marker = path.join(baseDir, "userdata", "telemetry-session");
      const events: Array<DesktopEvent> = [];
      const markers: Array<{ readonly reportId?: unknown; readonly startedAtMs?: unknown }> = [];
      const readMarker = fileSystem
        .readFileString(marker)
        .pipe(Effect.map((text) => markers.push(JSON.parse(text))));

      // Two runs that die: each leaves its marker behind for the next start.
      yield* runDesktopServer(baseDir, events, () => readMarker.pipe(Effect.orDie));
      const kept = yield* fileSystem.readFileString(marker).pipe(Effect.orElseSucceed(() => ""));
      yield* fileSystem.writeFileString(marker, JSON.stringify(markers[0]));
      yield* runDesktopServer(baseDir, events, () => readMarker.pipe(Effect.orDie));
      yield* fileSystem.writeFileString(marker, JSON.stringify(markers[1]));
      yield* runDesktopServer(baseDir, events, () => Effect.void);

      assert.equal(kept, "");
      const [first, second] = markers;
      assert.match(String(first?.reportId), /^[0-9a-f-]{36}$/);
      assert.notEqual(first?.reportId, second?.reportId);
      const reports = events.filter((event) => event.event === "app.unclean_exit");
      assert.deepEqual(
        reports.map((event) => [event.uuid, Date.parse(event.timestamp ?? "")]),
        [
          [first?.reportId, first?.startedAtMs],
          [second?.reportId, second?.startedAtMs],
        ],
      );
    }),
  );

  it.effect("explains an unclean exit with what the desktop app last saw", () =>
    Effect.gen(function* () {
      const fileSystem = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const baseDir = yield* fileSystem.makeTempDirectoryScoped({ prefix: "t3-telemetry-why-" });
      const marker = path.join(baseDir, "userdata", "telemetry-session");
      const desktopState = path.join(baseDir, "userdata", DESKTOP_SESSION_STATE_FILE);
      const sessionId = "3a4b5c6d-7e8f-4a9b-8c0d-1e2f3a4b5c6d";
      const startedAtMs = 1_000;
      yield* fileSystem.makeDirectory(path.dirname(marker), { recursive: true });

      const explain = (state: DesktopSessionState | "none") =>
        Effect.gen(function* () {
          const windowStartedAtMs = yield* Clock.currentTimeMillis;
          yield* fileSystem.writeFileString(
            marker,
            JSON.stringify({ sessionId, startedAtMs, uncleanStarts: 2, windowStartedAtMs }),
          );
          yield* state === "none"
            ? fileSystem.remove(desktopState, { force: true })
            : fileSystem.writeFileString(desktopState, JSON.stringify(state));
          const events: Array<DesktopEvent> = [];
          yield* runDesktopServer(baseDir, events, () => Effect.void);
          const { reason, exitCode, exitSignal, rendererReason, uncleanStarts } =
            events.find((event) => event.event === "app.unclean_exit")?.properties ?? {};
          return { reason, exitCode, exitSignal, rendererReason, uncleanStarts };
        });
      const seen = (last: DesktopSessionState["last"], atMs = startedAtMs + 1) => ({
        sessionId,
        atMs,
        last,
      });
      const unclean = (reason: string, details: Record<string, unknown> = {}) => ({
        reason,
        exitCode: undefined,
        exitSignal: undefined,
        rendererReason: undefined,
        uncleanStarts: 3,
        ...details,
      });

      const cases: ReadonlyArray<
        readonly [DesktopSessionState | "none", ReturnType<typeof unclean>]
      > = [
        // An OS shutdown that cut the stop short is not a crash and does not feed the crash loop.
        [seen({ state: "os_shutdown" }), unclean("os_shutdown", { uncleanStarts: 2 })],
        [seen({ state: "suspended" }), unclean("suspended")],
        [seen({ state: "stopping" }), unclean("stopping")],
        [
          seen({ state: "renderer_gone", reason: "crashed", exitCode: 5 }),
          unclean("renderer_gone", { rendererReason: "crashed", exitCode: 5 }),
        ],
        [
          seen({ state: "backend_exited", code: 1, signal: null }),
          unclean("backend_exited", { exitCode: 1 }),
        ],
        [
          seen({ state: "backend_exited", code: null, signal: "SIGKILL" }),
          unclean("backend_exited", { exitSignal: "SIGKILL" }),
        ],
        // Resumed, or the state of a backend that died before this one started.
        [seen({ state: "running" }), unclean("app_ended")],
        [seen({ state: "suspended" }, startedAtMs - 1), unclean("unknown")],
        [
          { ...seen({ state: "os_shutdown" }), sessionId: "4a5b6c7d-8e9f-4a0b-8c1d-2e3f4a5b6c7d" },
          unclean("unknown"),
        ],
        ["none", unclean("unknown")],
      ];
      for (const [state, expected] of cases) {
        assert.deepEqual(yield* explain(state), expected, JSON.stringify(state));
      }
    }),
  );

  it.effect("goes quiet while the server is crash looping", () =>
    Effect.gen(function* () {
      const fileSystem = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const baseDir = yield* fileSystem.makeTempDirectoryScoped({ prefix: "t3-telemetry-loop-" });
      const marker = path.join(baseDir, "userdata", "telemetry-session");
      const events: Array<SentEvent> = [];
      // The test clock runs on across tests, so the window starts now.
      const crash = (uncleanStarts: number) =>
        Effect.flatMap(Clock.currentTimeMillis, (windowStartedAtMs) =>
          fileSystem.writeFileString(marker, JSON.stringify({ uncleanStarts, windowStartedAtMs })),
        );

      yield* fileSystem.makeDirectory(path.dirname(marker), { recursive: true });
      // The tenth unclean start within the hour still reports.
      yield* crash(9);
      yield* runDesktopServer(baseDir, events, () => Effect.void);
      assert.deepEqual(
        events.find((event) => event.event === "app.unclean_exit")?.properties.uncleanStarts,
        10,
      );

      // The eleventh records nothing until it has stayed up for ten minutes.
      yield* crash(10);
      events.splice(0);
      yield* runDesktopServer(baseDir, events, (analytics) =>
        Effect.gen(function* () {
          yield* analytics.record("probe.early");
          yield* TestClock.adjust("10 minutes");
          yield* analytics.record("probe.late");
        }),
      );
      assert.deepEqual(
        events.map((event) => event.event),
        ["probe.late", "server.stopped"],
      );

      // An hour later the count starts over.
      yield* fileSystem.writeFileString(
        marker,
        JSON.stringify({ uncleanStarts: 40, windowStartedAtMs: -60 * 60 * 1000 }),
      );
      events.splice(0);
      yield* runDesktopServer(baseDir, events, () => Effect.void);
      assert.equal(
        events.find((event) => event.event === "app.unclean_exit")?.properties.uncleanStarts,
        1,
      );
    }),
  );

  it.effect("does not report milestones for an install first launched by an older build", () =>
    Effect.gen(function* () {
      const fileSystem = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const baseDir = yield* fileSystem.makeTempDirectoryScoped({
        prefix: "t3-telemetry-upgraded-",
      });
      yield* fileSystem.makeDirectory(path.join(baseDir, "userdata"), { recursive: true });
      yield* fileSystem.writeFileString(
        path.join(baseDir, "userdata", "telemetry-first-launch-v1"),
        "1\n",
      );
      const events: Array<DesktopEvent> = [];

      yield* runDesktopServer(baseDir, events, (analytics) =>
        analytics.recordMilestone("app.first_message_sent"),
      );

      assert.deepEqual(
        events.map((event) => event.event),
        ["server.started", "server.stopped"],
      );
    }),
  );

  it.effect("does not send batch requests when telemetry is disabled", () =>
    Effect.gen(function* () {
      const capturedPaths: Array<string> = [];
      const layerServerConfig = ServerConfig.ServerConfig.layerTest(process.cwd(), {
        prefix: "t3-telemetry-disabled-",
      });
      const layerTelemetry = AnalyticsService.layer.pipe(Layer.provideMerge(layerServerConfig));
      const layerConfig = ConfigProvider.layer(
        ConfigProvider.fromUnknown({
          T3CODE_TELEMETRY_ENABLED: false,
          T3CODE_TELEMETRY_KEY: "phc_test_key",
          T3CODE_TELEMETRY_HOST: "http://localhost",
        }),
      );
      const layerBatchServer = HttpServer.serve(
        Effect.gen(function* () {
          const request = yield* HttpServerRequest.HttpServerRequest;
          capturedPaths.push(request.url);
          return HttpServerResponse.jsonUnsafe({});
        }),
      );
      const layerRuntime = layerTelemetry.pipe(
        Layer.provide(layerConfig),
        Layer.provide(
          Layer.mergeAll(
            Layer.succeed(HostProcess.Platform, "linux"),
            Layer.succeed(HostProcess.Architecture, "arm64"),
            ManagedPolicy.layerTest(),
          ),
        ),
        Layer.provideMerge(NodeHttpServer.layerTest),
      );

      yield* Effect.gen(function* () {
        yield* Layer.launch(layerBatchServer).pipe(Effect.forkScoped);
        const analytics = yield* AnalyticsService.AnalyticsService;
        yield* analytics.record("test.disabled", { index: 1 });
        yield* analytics.flush;
        const config = yield* ServerConfig.ServerConfig;
        const fileSystem = yield* FileSystem.FileSystem;
        assert.isFalse(yield* fileSystem.exists(config.anonymousIdPath));
        assert.isFalse(yield* fileSystem.exists(`${config.stateDir}/telemetry-id`));
      }).pipe(Effect.provide(layerRuntime));

      assert.deepEqual(capturedPaths, []);
    }),
  );
});
