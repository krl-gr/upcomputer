import * as Effect from "effect/Effect";
import * as SqlClient from "effect/sql/SqlClient";

// Pages and documents that bots keep up to date. A version row never changes, except `state_json`,
// which holds what the person did in the page. The files a version bundles, and the pictures of
// it, live on disk under `artifacts/<id>/`; `assets_json` names them by hash.
export const ArtifactsMigration = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`CREATE TABLE artifacts (
    id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL,
    title TEXT NOT NULL,
    tags_json TEXT NOT NULL,
    kind TEXT NOT NULL,
    current_version INTEGER NOT NULL,
    created_by_json TEXT NOT NULL,
    source_thread_id TEXT,
    source_run_id TEXT,
    archived_at TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`;
  yield* sql`CREATE TABLE artifact_versions (
    artifact_id TEXT NOT NULL,
    version INTEGER NOT NULL,
    content TEXT NOT NULL,
    data TEXT,
    state_json TEXT,
    assets_json TEXT NOT NULL,
    author_json TEXT NOT NULL,
    summary TEXT NOT NULL,
    created_at TEXT NOT NULL,
    PRIMARY KEY (artifact_id, version)
  )`;
  yield* sql`CREATE INDEX artifacts_updated ON artifacts (updated_at)`;
});
