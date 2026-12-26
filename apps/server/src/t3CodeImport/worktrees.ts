import type * as SqlClient from "effect/sql/SqlClient";

import { IMPORTED_THREAD_ID_PREFIX } from "./threadEvents.ts";

/**
 * The worktrees of imported threads, each under an id of its own: the original thread in T3 Code
 * works there whatever happens to the copy here. Read from the event that created the copy, which
 * outlives its deletion and a move to another worktree.
 */
export const t3CodeWorktrees = (sql: SqlClient.SqlClient) => sql`
  SELECT 't3-code-original:' || thread.thread_id AS thread_id,
    json_extract(created.payload_json, '$.worktreePath') AS worktree_path
  FROM orchestration_v2_projection_threads AS thread
  JOIN orchestration_events AS created ON created.event_id = thread.thread_id || ':created'
  WHERE thread.thread_id >= ${IMPORTED_THREAD_ID_PREFIX}
    AND thread.thread_id < ${`${IMPORTED_THREAD_ID_PREFIX}~`}
    AND json_extract(created.payload_json, '$.worktreePath') IS NOT NULL
`;
