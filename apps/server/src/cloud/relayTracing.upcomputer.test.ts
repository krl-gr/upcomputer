import * as NodeServices from "@effect/platform-node/NodeServices";
import { expect, it } from "@effect/vitest";
import * as HostProcess from "@t3tools/shared/HostProcess";
import * as SecureRandom from "effect/crypto/SecureRandom";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as FetchHttpClient from "effect/http/FetchHttpClient";
import * as OtlpExporter from "effect/observability/OtlpExporter";

import * as ServerSecretStore from "../auth/ServerSecretStore.ts";
import * as ServerConfig from "../config.ts";
import * as ManagedPolicy from "../policy/ManagedPolicy.ts";
import { CLOUD_LINKED_USER_ID } from "./config.ts";
import { relayLayer } from "./relayTracing.ts";
import { traceRelayRequest } from "./traceRelayRequest.ts";

// Upstream traces requests that every start makes, so a sync can bring these uploads back.
it.effect("the server uploads relay traces only while it is linked to UpComputer Connect", () => {
  let uploads = 0;
  const layerTest = relayLayer(
    { serviceName: "t3code-server", runtime: "node", client: "environment-server" },
    (set) => Effect.sync(() => set("full")),
    { tracesUrl: "https://traces.example.com", tracesDataset: "relay", tracesToken: "token" },
  ).pipe(
    Layer.provideMerge(OtlpExporter.layerFlusher),
    Layer.provideMerge(ServerSecretStore.layer),
    Layer.provide(ManagedPolicy.layerTest()),
    Layer.provide(ServerConfig.layerTest(process.cwd(), { prefix: "t3-relay-traces-" })),
    Layer.provide(SecureRandom.layerWebCrypto),
    Layer.provideMerge(NodeServices.layer),
    Layer.provide(FetchHttpClient.layer),
    Layer.provide(
      Layer.succeed(FetchHttpClient.Fetch, async () => {
        uploads += 1;
        return new Response(null, { status: 202 });
      }),
    ),
  );
  return Effect.gen(function* () {
    const secrets = yield* ServerSecretStore.ServerSecretStore;
    const flusher = yield* OtlpExporter.Flusher;
    const request = Effect.void.pipe(
      Effect.withSpan("environment.metadata.descriptor"),
      traceRelayRequest,
      Effect.andThen(flusher.flush),
    );

    yield* request;
    expect(uploads).toBe(0);
    yield* secrets.set(CLOUD_LINKED_USER_ID, new TextEncoder().encode("user_1"));
    yield* request;
    expect(uploads).toBe(1);
    yield* secrets.remove(CLOUD_LINKED_USER_ID);
    yield* request;
    expect(uploads).toBe(1);
  }).pipe(Effect.provide(layerTest), Effect.provideService(HostProcess.Environment, {}));
});
