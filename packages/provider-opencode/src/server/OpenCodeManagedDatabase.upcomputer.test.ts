import * as NodeSqlite from "node:sqlite";

import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Path from "effect/Path";

import { makeOpenCodeManagedDatabase, MANAGED_DATABASE_NAME } from "./OpenCodeManagedDatabase.ts";

it.layer(NodeServices.layer)("OpenCode managed database", (it) => {
  const setup = Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const dataHome = yield* fs.makeTempDirectoryScoped({ prefix: "t3-opencode-database-" });
    const directory = path.join(dataHome, "opencode");
    yield* fs.makeDirectory(directory);
    const { withDatabase } = yield* makeOpenCodeManagedDatabase;
    return {
      createDatabase: (name: string, table: string) =>
        Effect.sync(() => {
          const database = new NodeSqlite.DatabaseSync(path.join(directory, name));
          database.exec(`CREATE TABLE ${table} (id TEXT)`);
          database.close();
        }),
      /** The `OPENCODE_DB` a command of this OpenCode runs with. */
      databaseOf: (binaryPath: string, environment: NodeJS.ProcessEnv = {}) =>
        withDatabase<Parameters<typeof withDatabase>[0]>({
          binaryPath,
          environment: { XDG_DATA_HOME: dataHome, ...environment },
        }).pipe(Effect.map((input) => input.environment?.OPENCODE_DB)),
    };
  });
  const managed = "C:\\h\\tools\\opencode\\1.19.3\\opencode.exe";

  it.effect("moves only the app's own 1.x off a database OpenCode 2 made", () =>
    Effect.gen(function* () {
      const { createDatabase, databaseOf } = yield* setup;
      assert.isUndefined(yield* databaseOf(managed), "a new computer keeps the default");

      yield* createDatabase("opencode.db", "session_message");
      assert.equal(yield* databaseOf(managed), MANAGED_DATABASE_NAME);
      assert.isUndefined(yield* databaseOf("opencode"), "the user's own OpenCode is left alone");
      assert.equal(yield* databaseOf(managed, { OPENCODE_DB: "mine.db" }), "mine.db");
    }),
  );

  it.effect("keeps a database that already holds the user's sessions, then its own", () =>
    Effect.gen(function* () {
      const { createDatabase, databaseOf } = yield* setup;
      yield* createDatabase("opencode.db", "session");
      assert.isUndefined(yield* databaseOf(managed));

      yield* createDatabase(MANAGED_DATABASE_NAME, "session");
      assert.equal(yield* databaseOf(managed), MANAGED_DATABASE_NAME);
    }),
  );
});
