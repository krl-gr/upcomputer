import * as Effect from "effect/Effect";
import * as SqlClient from "effect/sql/SqlClient";

// What a run on a linked computer must remember while that computer, or this one, is away.
export const RemoteRunContactMigration = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`ALTER TABLE task_agent_runs ADD COLUMN remote_contact_lost_at TEXT`;
  yield* sql`ALTER TABLE task_agent_runs ADD COLUMN remote_unreachable_ms INTEGER NOT NULL DEFAULT 0`;
  yield* sql`ALTER TABLE task_agent_runs ADD COLUMN remote_waiting_for TEXT`;
  yield* sql`ALTER TABLE task_agent_runs ADD COLUMN remote_start_sent INTEGER NOT NULL DEFAULT 0`;
  yield* sql`ALTER TABLE task_agent_runs ADD COLUMN remote_message TEXT`;
  yield* sql`ALTER TABLE task_agent_runs ADD COLUMN remote_stop TEXT`;
});
