import { assert, it } from "@effect/vitest";
import * as NodeCrypto from "@effect/platform-node/NodeCrypto";
import * as NodeServices from "@effect/platform-node/NodeServices";
import * as FeatureFlags from "@t3tools/shared/FeatureFlags";
import * as HostProcess from "@t3tools/shared/HostProcess";
import { SpawnExecutableResolution } from "@t3tools/shared/shell";
import * as SourceControlRateLimit from "@t3tools/source-control-core/server/SourceControlRateLimit";
import * as TestSourceControlHost from "@t3tools/source-control-testing/TestSourceControlHost";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as FetchHttpClient from "effect/http/FetchHttpClient";

import { sourceControlInstallHintText } from "../../../../packages/client-runtime/src/contractLabels.ts";
import * as ServerConfig from "../config.ts";
import * as ServerSettings from "../serverSettings.ts";
import * as VcsDriverRegistry from "../vcs/VcsDriverRegistry.ts";
import * as VcsProcess from "../vcs/VcsProcess.ts";
import * as BuiltInDrivers from "./builtInDrivers.ts";
import * as SourceControlDiscovery from "./SourceControlDiscovery.ts";
import * as SourceControlProviderRegistry from "./SourceControlProviderRegistry.ts";

const run = () => Effect.succeed(TestSourceControlHost.processOutput(""));

const layerBuiltInDiscovery = SourceControlDiscovery.layer.pipe(
  Layer.provide(SourceControlProviderRegistry.layer),
  Layer.provide(Layer.effect(BuiltInDrivers.SourceControlDrivers, BuiltInDrivers.make)),
  Layer.provide(
    Layer.mergeAll(
      FetchHttpClient.layer,
      FeatureFlags.layerTest(),
      SourceControlRateLimit.layer,
      TestSourceControlHost.layer({ process: { run } }),
      ServerSettings.ServerSettingsService.layerTest(),
      VcsDriverRegistry.layer,
    ),
  ),
  Layer.provide(Layer.succeed(VcsProcess.VcsProcess, VcsProcess.VcsProcess.of({ run }))),
  Layer.provide(ServerConfig.layerTest(process.cwd(), { prefix: "t3-source-control-hints-" })),
  Layer.provide(Layer.mergeAll(NodeServices.layer, NodeCrypto.layer)),
);

it.effect.each([
  { platform: "linux", foreign: /brew|winget|\| iex/ },
  { platform: "win32", foreign: /brew|\| sh/ },
] as const)("names only $platform installs, in words the clients translate", (system) =>
  Effect.gen(function* () {
    const discovery = yield* SourceControlDiscovery.SourceControlDiscovery;
    const result = yield* discovery.discover;
    const items = [...result.versionControlSystems, ...result.sourceControlProviders];
    assert.isAbove(items.length, 8);
    for (const { installHint } of items) {
      assert.notMatch(installHint, system.foreign);
      const translated = sourceControlInstallHintText(installHint, (() => "translated") as never);
      assert.strictEqual(translated, "translated", installHint);
    }
  }).pipe(
    Effect.provide(layerBuiltInDiscovery),
    Effect.provideService(SpawnExecutableResolution, () => undefined),
    Effect.provideService(HostProcess.Platform, system.platform),
  ),
);
