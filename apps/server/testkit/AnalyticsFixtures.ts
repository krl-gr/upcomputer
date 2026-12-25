import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Stream from "effect/Stream";

import { AnalyticsService } from "../src/telemetry/AnalyticsService.ts";

/** Record events in tests without reading an install ID or starting a delivery loop. */
export const makeTestAnalytics = (
  record: AnalyticsService["Service"]["record"] = () => Effect.succeed(false),
  overrides: Partial<AnalyticsService["Service"]> = {},
) =>
  AnalyticsService.of({
    status: Effect.succeed({ effectiveTier: "minimal", configuredTier: "minimal" }),
    statusChanges: Stream.empty,
    setTier: () => Effect.die("Unexpected telemetry change"),
    record,
    recordError: () => Effect.succeed(false),
    flush: Effect.void,
    recordOwners: () => Effect.void,
    watchOwners: () => Effect.void,
    recordMilestone: () => Effect.void,
    enabled: true,
    sessionId: undefined,
    internalDevice: Effect.succeed(false),
    setInternalDevice: (enabled) => Effect.succeed(enabled),
    preference: Effect.succeed({ enabled: true, lockedBy: null }),
    setUserEnabled: (enabled) => Effect.succeed({ enabled, lockedBy: null }),
    sendNow: () => Effect.succeed(true),
    ...overrides,
  });

export const layerTestAnalytics = Layer.succeed(AnalyticsService, makeTestAnalytics());
