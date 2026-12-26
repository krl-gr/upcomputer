// oxlint-disable effecttsgo/node-builtin-import -- clone-only copies and read-only SQLite handles have no Effect API
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";
import * as NodeSqlite from "node:sqlite";
import * as NodeURL from "node:url";

import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Schema from "effect/Schema";

export const T3_CODE_HOME_DIRECTORY = ".t3";
const USERDATA = "userdata";
/** Newest first: a T3 Code that moved to v2 keeps its old database beside the new one. */
const DATABASES = ["statev2.sqlite", "state.sqlite"] as const;
/** Up.computer V1 kept its data in this place too, under its own migration 33. */
const UPCOMPUTER_V1_LEDGER_ENTRY = { id: 33, name: "ProjectionThreadContext" };
const SNAPSHOT_PREFIX = ".t3-code-import-";
const SNAPSHOT_ATTEMPTS = 20;

export class T3CodeUnreadableError extends Schema.TaggedError<T3CodeUnreadableError>()(
  "T3CodeUnreadableError",
  { reason: Schema.Literals(["newer", "unreadable"]), cause: Schema.optional(Schema.Defect()) },
) {
  override get message(): string {
    return this.reason === "newer"
      ? "T3 Code's data was written by a newer version."
      : "T3 Code's data could not be read.";
  }
}

export class T3CodeDiskFullError extends Schema.TaggedError<T3CodeDiskFullError>()(
  "T3CodeDiskFullError",
  { neededBytes: Schema.Number },
) {}

export interface T3CodeFolder {
  /** Holds the database, `settings.json` and `attachments`. */
  readonly userdata: string;
  readonly databasePath: string;
}

/** The T3 Code data in `folder`, which may name the home or its `userdata`. */
export function findT3CodeFolder(folder: string, ownStateDir: string): T3CodeFolder | null {
  for (const userdata of [NodePath.join(folder, USERDATA), folder]) {
    const name = DATABASES.find((entry) => NodeFS.existsSync(NodePath.join(userdata, entry)));
    if (name === undefined || samePath(userdata, ownStateDir)) continue;
    const found = { userdata, databasePath: NodePath.join(userdata, name) };
    if (!isUpComputerV1(found)) return found;
  }
  return null;
}

function samePath(left: string, right: string) {
  try {
    return NodeFS.realpathSync(left) === NodeFS.realpathSync(right);
  } catch {
    return false;
  }
}

/**
 * One row of the live database, null when it cannot be read. SQLite creates and locks a `-shm`
 * file even for a read-only connection, so this opens the file as immutable, which touches nothing
 * but also misses what is only in the write-ahead log.
 */
function peek({ databasePath }: T3CodeFolder, query: string) {
  const url = NodeURL.pathToFileURL(databasePath);
  url.searchParams.set("immutable", "1");
  let database: NodeSqlite.DatabaseSync | undefined;
  try {
    database = new NodeSqlite.DatabaseSync(url, { readOnly: true });
    return database.prepare(query).get() ?? null;
  } catch {
    // A torn page or a missing table.
    return null;
  } finally {
    database?.close();
  }
}

const isUpComputerV1 = (folder: T3CodeFolder) =>
  peek(
    folder,
    `SELECT 1 FROM effect_sql_migrations
     WHERE migration_id = ${UPCOMPUTER_V1_LEDGER_ENTRY.id} AND name = '${UPCOMPUTER_V1_LEDGER_ENTRY.name}'`,
  ) !== null;

/** Whether the folder is worth an offer. Projects can still be only in the write-ahead log. */
export function holdsT3CodeProjects(folder: T3CodeFolder): boolean {
  return (
    peek(folder, "SELECT 1 FROM projection_projects WHERE deleted_at IS NULL LIMIT 1") !== null ||
    (NodeFS.statSync(`${folder.databasePath}-wal`, { throwIfNoEntry: false })?.size ?? 0) > 0
  );
}

export function lastUsedAt({ databasePath }: T3CodeFolder): number {
  return Math.max(
    ...[databasePath, `${databasePath}-wal`].map(
      (file) => NodeFS.statSync(file, { throwIfNoEntry: false })?.mtimeMs ?? 0,
    ),
  );
}

export function databaseBytes({ databasePath }: T3CodeFolder): number {
  return [databasePath, `${databasePath}-wal`].reduce(
    (total, file) => total + (NodeFS.statSync(file, { throwIfNoEntry: false })?.size ?? 0),
    0,
  );
}

export function freeBytes(directory: string): number {
  const disk = NodeFS.statfsSync(directory);
  return disk.bavail * disk.bsize;
}

export function isDiskFull(cause: unknown): boolean {
  for (let error = cause, depth = 0; error instanceof Error && depth < 10; depth += 1) {
    if ("code" in error && error.code === "ENOSPC") return true;
    if (/ENOSPC|database or disk is full/.test(error.message)) return true;
    error = error.cause;
  }
  return false;
}

const isMissing = (cause: unknown) =>
  cause instanceof Error && "code" in cause && cause.code === "ENOENT";

/**
 * A copy that shares blocks where the disk can. Node cannot insist on that on macOS, so a copy
 * that may cost the full size is only made when it fits.
 */
async function copyOrClone(source: string, target: string, free: (directory: string) => number) {
  try {
    await NodeFS.promises.copyFile(source, target, NodeFS.constants.COPYFILE_FICLONE_FORCE);
    return;
  } catch (cause) {
    if (isMissing(cause)) throw cause;
  }
  const { size } = await NodeFS.promises.stat(source);
  if (free(NodePath.dirname(target)) < size) throw new T3CodeDiskFullError({ neededBytes: size });
  await NodeFS.promises.copyFile(source, target, NodeFS.constants.COPYFILE_FICLONE);
}

const fingerprint = (file: string) => {
  const stat = NodeFS.statSync(file, { bigint: true });
  return `${stat.ino}:${stat.size}:${stat.mtimeNs}`;
};

/**
 * Copies the database and then its log. Commits that land in the log meanwhile are harmless, since
 * SQLite drops a torn tail. Only a checkpoint, which rewrites the database, calls for another try.
 */
async function copyDatabase(
  { databasePath }: T3CodeFolder,
  target: string,
  free: (directory: string) => number,
) {
  for (let attempt = 0; attempt < SNAPSHOT_ATTEMPTS; attempt += 1) {
    for (const suffix of ["", "-wal"]) NodeFS.rmSync(`${target}${suffix}`, { force: true });
    const before = fingerprint(databasePath);
    await copyOrClone(databasePath, target, free);
    try {
      await copyOrClone(`${databasePath}-wal`, `${target}-wal`, free);
    } catch (cause) {
      if (!isMissing(cause)) throw cause;
    }
    if (fingerprint(databasePath) === before) return;
  }
  throw new Error("T3 Code kept rewriting its database during the copy.");
}

const isT3CodeDiskFullError = Schema.is(T3CodeDiskFullError);

/** A private copy to read, removed with the scope. T3 Code's own files are never opened by SQLite. */
export const snapshotDatabase = Effect.fn("T3CodeImport.snapshotDatabase")(function* (
  folder: T3CodeFolder,
  stateDir: string,
  free: (directory: string) => number,
) {
  const fs = yield* FileSystem.FileSystem;
  const unreadable = (cause: unknown) =>
    isT3CodeDiskFullError(cause)
      ? cause
      : isDiskFull(cause)
        ? new T3CodeDiskFullError({ neededBytes: databaseBytes(folder) })
        : new T3CodeUnreadableError({ reason: "unreadable", cause });
  const directory = yield* fs
    .makeTempDirectoryScoped({
      directory: stateDir,
      prefix: `${SNAPSHOT_PREFIX}${process.pid}-`,
    })
    .pipe(Effect.mapError(unreadable));
  const target = NodePath.join(directory, "snapshot.sqlite");
  yield* Effect.tryPromise({
    try: () => copyDatabase(folder, target, free),
    catch: unreadable,
    // The scope removes the directory, so an interrupted copy has to finish first.
  }).pipe(Effect.uninterruptible);
  return yield* Effect.acquireRelease(
    Effect.try({
      try: () => {
        const database = new NodeSqlite.DatabaseSync(target);
        database.exec("PRAGMA query_only = ON");
        return database;
      },
      catch: unreadable,
    }),
    (database) => Effect.sync(() => database.close()),
  );
});

function isProcessAlive(pid: number) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (cause) {
    return cause instanceof Error && "code" in cause && cause.code === "EPERM";
  }
}

/** Copies left by a server that died. */
export function removeAbandonedSnapshots(stateDir: string) {
  for (const name of NodeFS.readdirSync(stateDir)) {
    if (!name.startsWith(SNAPSHOT_PREFIX)) continue;
    const pid = Number.parseInt(name.slice(SNAPSHOT_PREFIX.length), 10);
    if (pid !== process.pid && isProcessAlive(pid)) continue;
    NodeFS.rmSync(NodePath.join(stateDir, name), { recursive: true, force: true });
  }
}
