import * as Effect from "effect/Effect";
import * as SqlClient from "effect/sql/SqlClient";

/** A project's addition to the All chats instructions, empty until written. */
export const ProjectAllChatsMigration = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`
    ALTER TABLE task_project_prompt_settings ADD COLUMN all_chats TEXT NOT NULL DEFAULT ''
  `;
});
