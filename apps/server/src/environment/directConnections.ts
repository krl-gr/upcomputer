import * as Effect from "effect/Effect";
import * as Stream from "effect/Stream";

import * as ServerSettings from "../serverSettings.ts";

/**
 * Whether to listen on private networks: UpComputer Connect is on and the user allows direct
 * connections. Follows both live. Settings that cannot be read count as off, since these
 * connections are plain HTTP.
 */
export const directConnectionsWanted = Effect.fn("directConnectionsWanted")(function* (
  tunnelWanted: Stream.Stream<boolean>,
) {
  const serverSettings = yield* ServerSettings.ServerSettingsService;
  // Subscribed before the first read, so no change in between is lost.
  const changes = yield* serverSettings.subscribeChanges;
  const allowed = Stream.fromEffect(
    serverSettings.getSettings.pipe(
      Effect.map((settings) => settings.allowDirectConnections),
      Effect.orElseSucceed(() => false),
    ),
  ).pipe(
    Stream.concat(Stream.map(changes, (settings) => settings.allowDirectConnections)),
    Stream.changes,
  );
  return Stream.zipLatestWith(tunnelWanted, allowed, (tunnel, direct) => tunnel && direct);
});
