import * as NodeCrypto from "@effect/platform-node/NodeCrypto";
import * as NodeHttpServer from "@effect/platform-node/NodeHttpServer";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, it } from "@effect/vitest";
import {
  AuthAccessTokenType,
  AuthEnvironmentBootstrapTokenType,
  AuthTokenExchangeGrantType,
} from "@t3tools/contracts/auth";
import { EnvironmentHttpApi } from "@t3tools/contracts/environmentHttp";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Etag from "effect/http/Etag";
import * as HttpClient from "effect/http/HttpClient";
import * as HttpClientRequest from "effect/http/HttpClientRequest";
import * as HttpPlatform from "effect/http/HttpPlatform";
import * as HttpRouter from "effect/http/HttpRouter";
import * as HttpApi from "effect/http-api/HttpApi";
import * as HttpApiBuilder from "effect/http-api/HttpApiBuilder";
import * as TestClock from "effect/testing/TestClock";

import { makeTestAnalytics } from "../../testkit/AnalyticsFixtures.ts";
import * as EnvironmentAuth from "../auth/EnvironmentAuth.ts";
import * as AuthHttp from "../auth/http.ts";
import * as ServerSecretStore from "../auth/ServerSecretStore.ts";
import * as ServerConfig from "../config.ts";
import * as ServerEnvironment from "../environment/ServerEnvironment.ts";
import * as SqlitePersistence from "../persistence/Sqlite.ts";
import * as ManagedPolicy from "../policy/ManagedPolicy.ts";
import { AnalyticsService } from "./AnalyticsService.ts";

class AuthTestApi extends HttpApi.make("environment").add(EnvironmentHttpApi.groups.auth) {}

const platform = Layer.mergeAll(NodeServices.layer, NodeCrypto.layer);
const config = ServerConfig.layerTest(process.cwd(), { prefix: "pairing-telemetry-" });

it.effect("reports a shown code and how each use of it ended, never the code or a name", () =>
  Effect.gen(function* () {
    const events: Array<readonly [string, unknown]> = [];
    const auth = EnvironmentAuth.layer.pipe(
      Layer.provide(ManagedPolicy.layerTest()),
      Layer.provide(ServerSecretStore.layer),
      Layer.provide(ServerEnvironment.layerIdentity),
      Layer.provideMerge(SqlitePersistence.layerMemory),
    );
    const routes = HttpApiBuilder.layer(AuthTestApi).pipe(
      Layer.provide(AuthHttp.layer),
      Layer.provide(AuthHttp.layerAuthenticatedAuth),
      Layer.provide(
        Layer.succeed(
          AnalyticsService,
          makeTestAnalytics((event, properties) =>
            Effect.sync(() => {
              events.push([event, properties]);
              return true;
            }),
          ),
        ),
      ),
      Layer.provideMerge(auth),
      Layer.provide(HttpPlatform.layer),
      Layer.provide(Etag.layerWeak),
    );
    const services = yield* Layer.build(
      HttpRouter.serve(routes, { disableListenLog: true, disableLogger: true }).pipe(
        Layer.provideMerge(auth),
        Layer.provideMerge(NodeHttpServer.layerTest),
        Layer.provide(ServerSecretStore.layer),
        Layer.provide(config),
      ),
    );
    const serverAuth = Context.get(services, EnvironmentAuth.EnvironmentAuth);
    const client = Context.get(services, HttpClient.HttpClient);
    const session = yield* serverAuth.issueSession();
    const showCode = (body: Readonly<Record<string, unknown>>) =>
      HttpClientRequest.post("/api/auth/pairing-token").pipe(
        HttpClientRequest.setHeader("authorization", `Bearer ${session.token}`),
        HttpClientRequest.bodyJsonUnsafe(body),
        client.execute,
        Effect.flatMap((response) => response.json),
        Effect.map((reply) => reply as { readonly id: string; readonly credential: string }),
      );
    const pair = (credential: string) =>
      HttpClientRequest.post("/oauth/token").pipe(
        HttpClientRequest.bodyUrlParams({
          grant_type: AuthTokenExchangeGrantType,
          subject_token: credential,
          subject_token_type: AuthEnvironmentBootstrapTokenType,
          requested_token_type: AuthAccessTokenType,
          client_label: "Kim's phone",
          client_device_type: "mobile",
        }),
        client.execute,
        Effect.map((response) => response.status),
      );

    const code = yield* showCode({ label: "Kim's phone" });
    assert.strictEqual(yield* pair(code.credential), 200);
    assert.strictEqual(yield* pair(code.credential), 401);

    const revoked = yield* showCode({});
    yield* serverAuth.revokePairingLink(revoked.id);
    yield* pair(revoked.credential);

    const expired = yield* showCode({});
    yield* TestClock.adjust("10 minutes");
    yield* pair(expired.credential);

    yield* pair("ABCDEFGHJKMN".slice(0, code.credential.length));
    yield* pair("a-secret-of-another-kind");
    // UpComputer Connect signs devices in with codes of its own.
    const connect = yield* serverAuth.createPairingLink({ subject: "cloud-connect" });
    yield* pair(connect.credential);

    const failed = (reason: string) => [
      "pairing.finished",
      { device: "mobile", outcome: "failed", reason },
    ];
    assert.deepStrictEqual(events as ReadonlyArray<unknown>, [
      ["pairing.code_shown", undefined],
      ["pairing.finished", { device: "mobile", outcome: "paired" }],
      failed("already_used"),
      ["pairing.code_shown", undefined],
      failed("revoked"),
      ["pairing.code_shown", undefined],
      failed("expired"),
      failed("unknown_code"),
    ]);
  }).pipe(Effect.scoped, Effect.provide(platform)),
);
