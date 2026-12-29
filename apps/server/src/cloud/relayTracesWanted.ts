// oxlint-disable effecttsgo/node-builtin-import -- the tracer asks synchronously for every relay span
import * as NodeFS from "node:fs";

import * as Effect from "effect/Effect";
import * as Path from "effect/Path";

import * as ServerConfig from "../config.ts";
import { CLOUD_LINKED_USER_ID } from "./config.ts";

/**
 * Relay traces are about UpComputer Connect, so the server sends none while this computer is not
 * linked. Upstream also traces requests that every start makes, linked or not. The saved link is
 * looked up each time because the `up` command can link or unlink while the server runs. The
 * command line traces only inside Connect commands, so it needs no link.
 */
export const relayTracesWanted = Effect.fn("relayTracesWanted")(function* (client: string) {
  const path = yield* Path.Path;
  const { secretsDir } = yield* ServerConfig.ServerConfig;
  const savedLink = path.join(secretsDir, `${CLOUD_LINKED_USER_ID}.bin`);
  return client === "headless-cli" ? () => true : () => NodeFS.existsSync(savedLink);
});
