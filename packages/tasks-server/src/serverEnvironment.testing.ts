import { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import { ServerEnvironment } from "../../../apps/server/src/extensionApi.ts";

/** The computer the services under test run on, which task links name. */
export const TestServerEnvironment = Layer.mock(ServerEnvironment)({
  getEnvironmentId: Effect.succeed(EnvironmentId.make("environment-here")),
});
