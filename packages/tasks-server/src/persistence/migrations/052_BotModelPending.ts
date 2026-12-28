import * as Effect from "effect/Effect";
import * as SqlClient from "effect/sql/SqlClient";

/**
 * Set while the bot's chat has yet to switch to the model saved in the bot's settings: the models
 * the chat had or had queued when it was saved, as JSON.
 */
export const BotModelPendingMigration = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`ALTER TABLE bots ADD COLUMN model_pending TEXT`;
});
