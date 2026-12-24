import * as Effect from "effect/Effect";
import * as SqlClient from "effect/sql/SqlClient";

// Agents and runs from before this work on this computer, which null means.
export const RemoteAgentRunsMigration = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`ALTER TABLE task_agents ADD COLUMN run_on TEXT`;
  yield* sql`ALTER TABLE task_agent_runs ADD COLUMN environment_id TEXT`;
  yield* sql`ALTER TABLE task_agent_runs ADD COLUMN remote_thread_id TEXT`;
  yield* sql`ALTER TABLE task_agent_runs ADD COLUMN output_at_remote_start TEXT`;
  yield* sql`CREATE TABLE task_machine_notes (
    environment_id TEXT PRIMARY KEY,
    note TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`;
});
