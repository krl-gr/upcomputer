import * as Rpc from "effect/rpc/Rpc";
import * as RpcGroup from "effect/rpc/RpcGroup";
import * as Schema from "effect/Schema";

import { NonNegativeInt, ThreadId, TrimmedNonEmptyString } from "./baseSchemas.ts";

/** How a project in T3 Code relates to the ones here, matched by folder. */
export const T3CodeProjectState = Schema.Literals([
  "new",
  /** The folder is a project here too, so its threads join that project. */
  "here",
  /** Every thread was imported before. */
  "upToDate",
  /** The folder is gone from this computer. */
  "missing",
]);
export type T3CodeProjectState = typeof T3CodeProjectState.Type;

export const T3CodeProject = Schema.Struct({
  id: Schema.String,
  title: Schema.String,
  path: Schema.String,
  /** Threads that are not here yet. */
  threads: NonNegativeInt,
  state: T3CodeProjectState,
});
export type T3CodeProject = typeof T3CodeProject.Type;

/** Changed in T3 Code and different here; `keptHere` of them were also changed here. */
export const T3CodeChangeCounts = Schema.Struct({
  changed: NonNegativeInt,
  keptHere: NonNegativeInt,
});
export type T3CodeChangeCounts = typeof T3CodeChangeCounts.Type;

export const T3CodeScan = Schema.Union([
  Schema.Struct({
    kind: Schema.Literal("found"),
    data: Schema.Struct({
      folder: Schema.String,
      lastUsedAt: Schema.String,
      projects: Schema.Array(T3CodeProject),
      settings: T3CodeChangeCounts,
      shortcuts: T3CodeChangeCounts,
      /**
       * T3 Code's settings that each client keeps for itself, such as fonts. The client compares
       * them with its own and applies them, because the server cannot see those.
       */
      clientSettings: Schema.Record(Schema.String, Schema.Unknown),
      /** When this environment last imported from this folder. */
      importedAt: Schema.NullOr(Schema.String),
    }),
  }),
  Schema.Struct({
    kind: Schema.Literal("notFound"),
    folder: Schema.String,
    /** True once a folder the user picked holds no T3 Code data either. */
    picked: Schema.Boolean,
  }),
  Schema.Struct({
    kind: Schema.Literal("blocked"),
    folder: Schema.String,
    /** `newer`: a later T3 Code wrote the data than this build can read. */
    reason: Schema.Literals(["newer", "unreadable"]),
  }),
  /** No room for the copy that the data is read from. */
  Schema.Struct({
    kind: Schema.Literal("diskFull"),
    folder: Schema.String,
    neededBytes: NonNegativeInt,
  }),
]);
export type T3CodeScan = typeof T3CodeScan.Type;

export const T3CodeImportResult = Schema.Struct({
  projects: NonNegativeInt,
  joined: NonNegativeInt,
  threads: NonNegativeInt,
  archived: NonNegativeInt,
  failedThreads: NonNegativeInt,
  settings: NonNegativeInt,
  settingsKept: NonNegativeInt,
  shortcuts: NonNegativeInt,
  /** Imported threads that still work in a folder T3 Code made. */
  worktrees: NonNegativeInt,
  /** The imported thread with the newest activity that is not archived. */
  latestThreadId: Schema.NullOr(ThreadId),
});
export type T3CodeImportResult = typeof T3CodeImportResult.Type;

export const T3CodeImportJob = Schema.Union([
  Schema.Struct({
    kind: Schema.Literal("running"),
    step: Schema.Literals(["reading", "threads", "settings"]),
    done: NonNegativeInt,
    total: NonNegativeInt,
  }),
  Schema.Struct({
    kind: Schema.Literal("stopped"),
    done: NonNegativeInt,
    total: NonNegativeInt,
  }),
  Schema.Struct({ kind: Schema.Literal("done"), result: T3CodeImportResult }),
  Schema.Struct({
    kind: Schema.Literal("failed"),
    reason: Schema.Literals(["diskFull", "interrupted"]),
    neededBytes: Schema.optionalKey(NonNegativeInt),
  }),
]);
export type T3CodeImportJob = typeof T3CodeImportJob.Type;

/** What every client shows without reading T3 Code's data. */
export const T3CodeImportStatus = Schema.Struct({
  /** T3 Code's data is on this computer, and nobody imported or dismissed it yet. */
  offerOpen: Schema.Boolean,
  job: Schema.NullOr(T3CodeImportJob),
});
export type T3CodeImportStatus = typeof T3CodeImportStatus.Type;

export const T3CodeImportStart = Schema.Struct({
  folder: TrimmedNonEmptyString,
  projectIds: Schema.Array(Schema.String).check(Schema.isMaxLength(10_000)),
  settings: Schema.Boolean,
  shortcuts: Schema.Boolean,
  /** What the client applied and kept of `clientSettings`, so every client reports the same. */
  clientSettings: Schema.Struct({ applied: NonNegativeInt, kept: NonNegativeInt }),
});
export type T3CodeImportStart = typeof T3CodeImportStart.Type;

export const T3_CODE_IMPORT_RPC_NAMESPACE = "upcomputer.t3-code-import.v1";
export const T3_CODE_IMPORT_RPC_METHODS = {
  watch: `${T3_CODE_IMPORT_RPC_NAMESPACE}.watch`,
  scan: `${T3_CODE_IMPORT_RPC_NAMESPACE}.scan`,
  start: `${T3_CODE_IMPORT_RPC_NAMESPACE}.start`,
  stop: `${T3_CODE_IMPORT_RPC_NAMESPACE}.stop`,
  clear: `${T3_CODE_IMPORT_RPC_NAMESPACE}.clear`,
  dismiss: `${T3_CODE_IMPORT_RPC_NAMESPACE}.dismiss`,
} as const;

/** The import from T3 Code, a product feature on the core WebSocket transport. */
export const T3CodeImportRpcGroup = RpcGroup.make(
  Rpc.make(T3_CODE_IMPORT_RPC_METHODS.watch, {
    payload: Schema.Struct({}),
    success: T3CodeImportStatus,
    stream: true,
  }),
  Rpc.make(T3_CODE_IMPORT_RPC_METHODS.scan, {
    /** Without a folder, the usual place and then the folder of the last import. */
    payload: Schema.Struct({ folder: Schema.optionalKey(TrimmedNonEmptyString) }),
    success: T3CodeScan,
  }),
  /** Joins the import already running, if there is one. */
  Rpc.make(T3_CODE_IMPORT_RPC_METHODS.start, { payload: T3CodeImportStart }),
  Rpc.make(T3_CODE_IMPORT_RPC_METHODS.stop, { payload: Schema.Struct({}) }),
  /** Forgets how the last import ended. */
  Rpc.make(T3_CODE_IMPORT_RPC_METHODS.clear, { payload: Schema.Struct({}) }),
  /** Hides the offer for good. */
  Rpc.make(T3_CODE_IMPORT_RPC_METHODS.dismiss, { payload: Schema.Struct({}) }),
);
