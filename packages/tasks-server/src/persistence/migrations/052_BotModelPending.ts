import * as Effect from "effect/Effect";
import * as SqlClient from "effect/sql/SqlClient";

/** 1 while the bot's chat has yet to switch to the model saved in the bot's settings. */
export const BotModelPendingMigration = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`ALTER TABLE bots ADD COLUMN model_pending INTEGER NOT NULL DEFAULT 0`;
});
