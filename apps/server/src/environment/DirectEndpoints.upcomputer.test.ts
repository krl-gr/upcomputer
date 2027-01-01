import * as NodeServices from "@effect/platform-node/NodeServices";
import { describe, expect, it } from "@effect/vitest";
import { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import * as HostProcess from "@t3tools/shared/HostProcess";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Queue from "effect/Queue";
import * as Stream from "effect/Stream";
import * as HttpClient from "effect/http/HttpClient";

import * as ManagedEndpointRuntime from "../cloud/ManagedEndpointRuntime.ts";
import * as ServerConfig from "../config.ts";
import * as ServerSettings from "../serverSettings.ts";
import * as DirectEndpoints from "./DirectEndpoints.ts";
import * as PrivateNetworkListener from "./PrivateNetworkListener.ts";
import * as ServerEnvironment from "./ServerEnvironment.ts";

const address = (value: string) => ({
  address: value,
  netmask: "255.255.255.0",
  family: "IPv4" as const,
  mac: "aa:bb:cc:dd:ee:ff",
  internal: false,
  cidr: `${value}/24`,
});

const TAILNET = "100.101.102.103";
const DIRECT = [{ kind: "tailnet", httpBaseUrl: `http://${TAILNET}:3773/` }];

/**
 * A server with UpComputer Connect on. It runs on a virtual machine, which opens only its tailnet
 * address and needs no cloud check over the network.
 */
const startLinked = Effect.fnUntraced(function* (
  config: Partial<ServerConfig.ServerConfig["Service"]>,
  settings: Parameters<typeof ServerSettings.layerTest>[0] = {},
) {
  const listened = yield* Queue.unbounded<ReadonlyArray<string>>();
  const settingsContext = yield* Layer.build(ServerSettings.layerTest(settings));
  const service = yield* DirectEndpoints.make.pipe(
    Effect.provide(
      Layer.mergeAll(
        Layer.succeedContext(settingsContext),
        Layer.effect(
          ServerConfig.ServerConfig,
          Effect.map(ServerConfig.ServerConfig, (base) => ({ ...base, port: 3773, ...config })),
        ).pipe(
          Layer.provide(ServerConfig.layerTest(process.cwd(), { prefix: "upcomputer-direct-" })),
          Layer.provide(NodeServices.layer),
        ),
        Layer.succeed(ServerEnvironment.ServerEnvironment, {
          getEnvironmentId: Effect.succeed(EnvironmentId.make("direct-test")),
          getDescriptor: Effect.die("unused"),
        }),
        Layer.succeed(PrivateNetworkListener.PrivateNetworkListener, {
          listen: (addresses) =>
            Queue.offer(listened, addresses).pipe(Effect.as(new Set(addresses))),
        }),
        Layer.succeed(ManagedEndpointRuntime.CloudManagedEndpointRuntime, {
          applyConfig: () => Effect.die("unused"),
          inspectConnector: Effect.succeed(null),
          readinessChanged: Stream.empty,
          recoveryRequests: Stream.empty,
          requestRecovery: () => Effect.void,
          restartConnector: () => Effect.succeed(false),
          tunnelConnected: Stream.empty,
          tunnelWanted: Stream.make(true),
          withLinkStateLock: (effect) => effect,
        }),
        Layer.succeed(HostProcess.Platform, "linux"),
        Layer.succeed(HostProcess.NetworkInterfaces, () => ({
          eth0: [address("192.168.1.10")],
          tailscale0: [address(TAILNET)],
        })),
        FileSystem.layerNoop({
          exists: () => Effect.succeed(false),
          readFileString: (path) =>
            Effect.succeed(path === "/proc/cpuinfo" ? "flags\t\t: fpu hypervisor\n" : ""),
        }),
        Layer.succeed(
          HttpClient.HttpClient,
          HttpClient.make(() => Effect.die("unused")),
        ),
      ).pipe(Layer.provideMerge(NodeServices.layer)),
    ),
  );
  const { updateSettings } = yield* ServerSettings.ServerSettingsService.pipe(
    Effect.provide(settingsContext),
  );
  return { service, listened, updateSettings };
});

describe("direct connections with UpComputer Connect on", () => {
  it.effect("are off until the user allows them, and then follow the setting live", () =>
    Effect.gen(function* () {
      const { service, listened, updateSettings } = yield* startLinked({ loopbackByDefault: true });
      expect(yield* Queue.take(listened)).toEqual([]);
      const discovery = yield* DirectEndpoints.startDiscovery(service);
      expect(yield* Queue.take(listened)).toEqual([]);

      // Connected clients hear of each change without subscribing again.
      const reported = yield* Queue.unbounded<ReadonlyArray<unknown>>();
      yield* discovery.updates.pipe(
        Stream.runForEach((endpoints) => Queue.offer(reported, endpoints)),
        Effect.forkScoped,
      );
      expect(yield* Queue.take(reported)).toEqual([]);

      yield* updateSettings({ allowDirectConnections: true });
      expect(yield* Queue.take(listened)).toEqual([TAILNET]);
      expect(yield* Queue.take(reported)).toEqual(DIRECT);
      expect(yield* service.resolve()).toEqual(DIRECT);
      yield* Queue.clear(listened);

      yield* updateSettings({ allowDirectConnections: false });
      expect(yield* Queue.take(listened)).toEqual([]);
      expect(yield* Queue.take(reported)).toEqual([]);
      expect(yield* service.resolve()).toEqual([]);
    }),
  );

  it.effect("open with the server while the setting is on", () =>
    Effect.gen(function* () {
      const { listened } = yield* startLinked(
        { loopbackByDefault: true },
        { allowDirectConnections: true },
      );
      expect(yield* Queue.take(listened)).toEqual([TAILNET]);
    }),
  );

  it.effect("leave a server alone whose host the user set", () =>
    Effect.gen(function* () {
      const { service, listened, updateSettings } = yield* startLinked({ host: "192.168.1.10" });
      const own = [{ kind: "lan", httpBaseUrl: "http://192.168.1.10:3773/" }];
      expect(yield* service.resolve()).toEqual(own);
      yield* updateSettings({ allowDirectConnections: true });
      expect(yield* service.resolve()).toEqual(own);
      expect(yield* Queue.size(listened)).toBe(0);
    }),
  );
});
