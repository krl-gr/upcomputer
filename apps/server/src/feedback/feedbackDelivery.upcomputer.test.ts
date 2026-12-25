import * as NodeCrypto from "@effect/platform-node/NodeCrypto";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, it } from "@effect/vitest";
import * as HostProcess from "@t3tools/shared/HostProcess";
import * as ConfigProvider from "effect/ConfigProvider";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";
import * as HttpClient from "effect/http/HttpClient";
import * as HttpClientResponse from "effect/http/HttpClientResponse";

import * as ServerConfig from "../config.ts";
import * as ManagedPolicy from "../policy/ManagedPolicy.ts";
import * as AnalyticsService from "../telemetry/AnalyticsService.ts";

const decodeBatch = Schema.decodeEffect(
  Schema.fromJsonString(
    Schema.Struct({
      api_key: Schema.String,
      batch: Schema.Array(
        Schema.Struct({
          event: Schema.String,
          properties: Schema.Record(Schema.String, Schema.Unknown),
        }),
      ),
    }),
  ),
);

const APPROVED_REPORT = {
  kind: "bug",
  subject: "preview_open",
  expected: "The tab opens",
  actual: "Nothing happens",
  workaround: "",
  trace: null,
  userRequested: true,
  source: "mcp",
  provider: "codex",
  model: "gpt-6-codex",
};

it.layer(Layer.mergeAll(NodeServices.layer, NodeCrypto.layer))(
  "where agent feedback goes",
  (it) => {
    it.effect(
      "an approved report goes to Up.computer's analytics, never while telemetry is off",
      () =>
        Effect.gen(function* () {
          const requests: Array<{ readonly url: string; readonly body: string }> = [];
          const client = HttpClient.make((request) =>
            Effect.sync(() => {
              const { body } = request;
              requests.push({
                url: request.url,
                body: body._tag === "Uint8Array" ? new TextDecoder().decode(body.body) : "",
              });
              return HttpClientResponse.fromWeb(request, new Response(null, { status: 204 }));
            }),
          );
          const layerAnalytics = AnalyticsService.layer.pipe(
            Layer.provide(
              ServerConfig.layerTest(process.cwd(), { prefix: "upcomputer-feedback-" }),
            ),
            Layer.provide(
              ConfigProvider.layer(ConfigProvider.fromUnknown({ T3CODE_TELEMETRY_ENABLED: true })),
            ),
            Layer.provide(Layer.succeed(HostProcess.Environment, {})),
            Layer.provide(Layer.succeed(HttpClient.HttpClient, client)),
            Layer.provide(ManagedPolicy.layerTest()),
          );
          yield* Effect.gen(function* () {
            const analytics = yield* AnalyticsService.AnalyticsService;
            assert.isTrue(yield* analytics.record("agent.feedback", APPROVED_REPORT));
            yield* analytics.flush;
            const sentWhileOn = requests.length;
            yield* analytics.setUserEnabled(false);
            assert.isFalse(yield* analytics.record("agent.feedback", APPROVED_REPORT));
            yield* analytics.flush;
            assert.lengthOf(requests, sentWhileOn);
          }).pipe(Effect.provide(layerAnalytics));

          const batches = yield* Effect.forEach(requests, ({ url, body }) =>
            Effect.map(decodeBatch(body), (sent) => ({ url, ...sent })),
          );
          const reports = batches.filter(({ batch }) =>
            batch.some(({ event }) => event === "agent.feedback"),
          );
          assert.lengthOf(reports, 1);
          const { url, api_key, batch } = reports[0]!;
          // The project that "Send feedback" and surveys use, too.
          assert.strictEqual(url, "https://us.i.posthog.com/batch/");
          assert.strictEqual(api_key, "phc_uqRUAQavAKuUny7uFxm8tqr6nyVDpdoSARKsWNzs8wBx");
          // A request of its own, so nothing links it to this install.
          assert.lengthOf(batch, 1);
          const { t3CodeVersion, telemetryChannel, ...properties } = batch[0]!.properties;
          assert.isString(t3CodeVersion);
          assert.isString(telemetryChannel);
          assert.deepEqual(properties, {
            ...APPROVED_REPORT,
            $process_person_profile: false,
            $ip: "127.0.0.1",
            $geoip_disable: true,
          });
        }),
    );
  },
);
