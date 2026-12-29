import { RelayClientTracer } from "@t3tools/shared/relayTracing";
import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Tracer from "effect/Tracer";
import * as ManagedRelay from "./managedRelay.ts";
import * as RpcHttp from "../rpc/http.ts";

const layerOfflineRelay = ManagedRelay.layer({
  relayUrl: "https://relay.example.test",
  clientId: "t3-mobile",
}).pipe(
  Layer.provide(
    Layer.succeed(
      ManagedRelay.ManagedRelayDpopSigner,
      ManagedRelay.ManagedRelayDpopSigner.of({
        thumbprint: Effect.succeed("client-thumbprint"),
        createProof: ({ url }) => Effect.succeed(`proof:${url}`),
      }),
    ),
  ),
  Layer.provide(RpcHttp.layerRemoteHttpClient(() => Promise.reject(new Error("offline")))),
);

// Upstream traces the reset, so a sync can bring it back.
it.effect("sends no relay trace for the token reset at a start without an account", () => {
  const traced: Array<string> = [];
  const tracer = Tracer.make({
    span: (options) => {
      traced.push(options.name);
      return new Tracer.NativeSpan(options);
    },
  });

  return Effect.gen(function* () {
    const relayClient = yield* ManagedRelay.ManagedRelayClient;
    yield* relayClient.resetTokenCache;
    expect(traced).toEqual([]);
    yield* relayClient.listEnvironments({ clerkToken: "clerk-token" }).pipe(Effect.ignore);
    expect(traced).toContain("clientRuntime.managedRelay.listEnvironments");
  }).pipe(
    Effect.provideService(RelayClientTracer, Option.some(tracer)),
    Effect.provide(layerOfflineRelay),
  );
});
