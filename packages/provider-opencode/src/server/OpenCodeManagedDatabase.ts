// UpComputer: OpenCode 2 keeps its data in the same opencode.db as 1.x, in tables 1.x does not
// know, and the app-managed 1.x then exits with "Database is not empty and has no session table"
// on every start. That copy gets a database of its own beside it. Any other opencode.db stays in
// use, so nobody's sessions move.
import * as NodeOS from "node:os";
import * as NodeSqlite from "node:sqlite";

import * as HostProcess from "@t3tools/shared/HostProcess";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Path from "effect/Path";
import * as Schema from "effect/Schema";

import { managedOpenCodeV1Version } from "./OpenCodeConfigDependencies.ts";

/** OpenCode resolves a relative `OPENCODE_DB` in its data directory; usage.ts reads this name too. */
export const MANAGED_DATABASE_NAME = "opencode-upcomputer.db";

class DatabaseReadError extends Schema.TaggedError<DatabaseReadError>()("DatabaseReadError", {
  cause: Schema.Defect(),
}) {}

/** Whether the database holds tables but not the one 1.x requires; false when it cannot be read. */
const belongsToAnotherVersion = (databasePath: string) =>
  Effect.try({
    try: () => {
      const database = new NodeSqlite.DatabaseSync(databasePath, { readOnly: true });
      try {
        const names = database
          .prepare("SELECT name FROM sqlite_master WHERE type = 'table'")
          .all()
          .map((row) => row.name);
        return names.length > 0 && !names.includes("session");
      } finally {
        database.close();
      }
    },
    catch: (cause) => new DatabaseReadError({ cause }),
  }).pipe(Effect.orElseSucceed(() => false));

export const makeOpenCodeManagedDatabase = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const platform = yield* HostProcess.Platform;
  const exists = (file: string) => fs.exists(file).pipe(Effect.orElseSucceed(() => false));

  /** The command's input, with the managed copy's own database when it needs one. */
  const withDatabase = Effect.fn("OpenCodeManagedDatabase.withDatabase")(function* <
    Input extends { readonly binaryPath: string; readonly environment?: NodeJS.ProcessEnv },
  >(input: Input): Effect.fn.Return<Input> {
    if (managedOpenCodeV1Version(input.binaryPath) === null) return input;
    const environment = input.environment ?? process.env;
    if (environment.OPENCODE_DB) return input;
    const home =
      (platform === "win32" ? environment.USERPROFILE : environment.HOME) || NodeOS.homedir();
    const directory = path.join(
      environment.XDG_DATA_HOME || path.join(home, ".local", "share"),
      "opencode",
    );
    const defaultDatabase = path.join(directory, "opencode.db");
    // Once made, it holds this copy's sessions, so it stays in use whatever opencode.db becomes.
    const own =
      (yield* exists(path.join(directory, MANAGED_DATABASE_NAME))) ||
      ((yield* exists(defaultDatabase)) && (yield* belongsToAnotherVersion(defaultDatabase)));
    return own
      ? { ...input, environment: { ...environment, OPENCODE_DB: MANAGED_DATABASE_NAME } }
      : input;
  });

  return { withDatabase } as const;
});
