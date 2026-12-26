import * as Effect from "effect/Effect";
import * as SqlClient from "effect/sql/SqlClient";

/** The bot's place among this computer's bots; NULL until someone reorders them. */
export const BotOrderMigration = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`ALTER TABLE bots ADD COLUMN sort_order INTEGER`;
});
