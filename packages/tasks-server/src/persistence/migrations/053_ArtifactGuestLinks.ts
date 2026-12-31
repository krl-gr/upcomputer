import * as Effect from "effect/Effect";
import * as SqlClient from "effect/sql/SqlClient";

/**
 * One guest link per artifact, with what its guest did in the page. `patch_json` holds the
 * top-level state keys the guest set, apart from the owner's own `state_json`, and null while
 * nothing waits for the owner. A row stays while its link is open or a patch waits.
 */
export const ArtifactGuestLinksMigration = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`CREATE TABLE artifact_guest_links (
    artifact_id TEXT PRIMARY KEY,
    link_id TEXT NOT NULL UNIQUE,
    host TEXT NOT NULL,
    created_at TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    ended_at TEXT,
    guest_name TEXT,
    patch_json TEXT,
    revision INTEGER NOT NULL DEFAULT 0,
    round INTEGER NOT NULL DEFAULT 1
  )`;
});
