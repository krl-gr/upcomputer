import * as Effect from "effect/Effect";
import * as SqlClient from "effect/sql/SqlClient";

export const SharedBotsMigration = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`ALTER TABLE bots ADD COLUMN shared INTEGER NOT NULL DEFAULT 0`;
  // When the shared settings last changed, and their digest then. Null for a bot not shared.
  yield* sql`ALTER TABLE bots ADD COLUMN definition_at TEXT`;
  yield* sql`ALTER TABLE bots ADD COLUMN definition_digest TEXT`;
  // When a memory written on another computer reached this one.
  yield* sql`ALTER TABLE bot_memories ADD COLUMN received_at TEXT`;
  // The bot's chats on the other computers that share it, with their latest messages.
  yield* sql`CREATE TABLE bot_elsewhere (
    agent_id TEXT NOT NULL,
    environment_id TEXT NOT NULL,
    chat_json TEXT NOT NULL,
    PRIMARY KEY (agent_id, environment_id)
  )`;
  // Bots whose sharing ended, removed or not, so an older copy elsewhere cannot start it again.
  yield* sql`CREATE TABLE bot_endings (
    agent_id TEXT PRIMARY KEY,
    ended_at TEXT NOT NULL,
    removed INTEGER NOT NULL
  )`;
});
