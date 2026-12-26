import { CommandId, ProjectId, type ThreadId } from "@t3tools/contracts/baseSchemas";
import { ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import type {
  T3CodeImportJob,
  T3CodeImportResult,
  T3CodeImportStart,
  T3CodeImportStatus,
  T3CodeProject,
  T3CodeScan,
} from "@t3tools/contracts/t3CodeImport";
import * as HostProcess from "@t3tools/shared/HostProcess";
import { writeFileStringAtomically } from "@t3tools/shared/atomicWrite";
import { isSameOrInsideProjectPath, normalizeProjectPathForComparison } from "@t3tools/shared/path";
import { isProductKeybindingCommandShown } from "@t3tools/shared/productFlags";
import * as Cause from "effect/Cause";
import * as Clock from "effect/Clock";
import * as Context from "effect/Context";
import * as SecureRandom from "effect/crypto/SecureRandom";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Fiber from "effect/Fiber";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Path from "effect/Path";
import * as Schema from "effect/Schema";
import * as Semaphore from "effect/Semaphore";
import * as SqlClient from "effect/sql/SqlClient";
import * as Stream from "effect/Stream";
import * as SubscriptionRef from "effect/SubscriptionRef";

import * as ServerConfig from "../config.ts";
import * as Keybindings from "../keybindings.ts";
import * as EventSink from "../orchestration-v2/EventSink.ts";
import { expandHomePath } from "../os-jank.ts";
import { ServerProduct } from "../product/ServerProduct.ts";
import * as ManagedProjectFolders from "../project/ManagedProjectFolders.ts";
import * as ProjectService from "../project/ProjectService.ts";
import * as ServerSettings from "../serverSettings.ts";
import { attachmentBytes, listAttachments, makeAttachmentCopier } from "./attachments.ts";
import { makeT3CodeReader, type SourceProject } from "./reader.ts";
import {
  changedClientSettings,
  importedInstances,
  planServerSettings,
  planShortcuts,
  readSettingsFiles,
} from "./settingsImport.ts";
import {
  databaseBytes,
  findT3CodeFolder,
  freeBytes,
  holdsT3CodeProjects,
  isDiskFull,
  lastUsedAt,
  removeAbandonedSnapshots,
  snapshotDatabase,
  T3_CODE_HOME_DIRECTORY,
  T3CodeDiskFullError,
  type T3CodeFolder,
  T3CodeUnreadableError,
} from "./source.ts";
import {
  IMPORTED_THREAD_ID_PREFIX,
  importedThreadEvents,
  importedThreadId,
  isSettled,
} from "./threadEvents.ts";

const STATE_FILE = "t3-code-import.json";
const PROGRESS_INTERVAL_MS = 250;
/** What an imported thread takes here next to its share of T3 Code's database. */
const SPACE_FACTOR = 1.5;

const State = Schema.Struct({
  dismissedAt: Schema.optionalKey(Schema.String),
  /** Set while an import runs, so a server that starts with it knows that one was cut off. */
  runningSince: Schema.optionalKey(Schema.String),
  /** When each `userdata` folder was last imported. */
  imports: Schema.Record(Schema.String, Schema.String),
});
type State = typeof State.Type;
const decodeState = Schema.decodeUnknownOption(Schema.fromJsonString(State));
const encodeState = Schema.encodeSync(Schema.fromJsonString(State));

const isUnreadable = Schema.is(T3CodeUnreadableError);
const isDiskFullError = Schema.is(T3CodeDiskFullError);

/**
 * Copies projects, threads, settings and shortcuts from T3 Code on this computer. T3 Code's files
 * are only ever read. One import runs at a time, and every client sees the same one.
 */
export class T3CodeImport extends Context.Service<
  T3CodeImport,
  {
    readonly watch: Stream.Stream<T3CodeImportStatus>;
    readonly scan: (input: { readonly folder?: string }) => Effect.Effect<T3CodeScan>;
    readonly start: (input: T3CodeImportStart) => Effect.Effect<void>;
    readonly stop: Effect.Effect<void>;
    readonly clear: Effect.Effect<void>;
    readonly dismiss: Effect.Effect<void>;
  }
>()("t3/t3CodeImport/T3CodeImport") {}

const make = Effect.fn("T3CodeImport.make")(function* (free: (directory: string) => number) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const sql = yield* SqlClient.SqlClient;
  const crypto = yield* SecureRandom.SecureRandom;
  const eventSink = yield* EventSink.EventSinkV2;
  const projects = yield* ProjectService.ProjectService;
  const managedFolders = yield* ManagedProjectFolders.ManagedProjectFolders;
  const settingsService = yield* ServerSettings.ServerSettingsService;
  const keybindings = yield* Keybindings.Keybindings;
  const { flags } = yield* ServerProduct;
  const { stateDir, attachmentsDir } = yield* ServerConfig.ServerConfig;
  const home = yield* HostProcess.HomeDirectory;
  const scope = yield* Effect.scope;
  const fileContext = yield* Effect.context<FileSystem.FileSystem | Path.Path>();

  const defaultUserdata = path.join(home, T3_CODE_HOME_DIRECTORY, "userdata");
  const display = (folder: string) =>
    isSameOrInsideProjectPath(home, folder) && folder !== home
      ? path.join("~", path.relative(home, folder))
      : folder;

  const statePath = path.join(stateDir, STATE_FILE);
  let state: State = yield* fs.readFileString(statePath).pipe(
    Effect.map((text) => Option.getOrElse(decodeState(text), (): State => ({ imports: {} }))),
    Effect.orElseSucceed((): State => ({ imports: {} })),
  );
  const saveState = Effect.fn("T3CodeImport.saveState")(function* (next: State) {
    state = next;
    yield* writeFileStringAtomically({ filePath: statePath, contents: encodeState(next) }).pipe(
      Effect.provideContext(fileContext),
      Effect.catchCause((cause) => Effect.logWarning("Could not save the import state", { cause })),
    );
  });
  const forgetRunning = Effect.suspend(() => {
    const { runningSince: _runningSince, ...rest } = state;
    return saveState(rest);
  });

  yield* Effect.sync(() => removeAbandonedSnapshots(stateDir)).pipe(
    Effect.catchCause((cause) =>
      Effect.logWarning("Could not remove copies of T3 Code's data", { cause }),
    ),
  );

  const interrupted = { kind: "failed", reason: "interrupted" } as const;
  const status = yield* SubscriptionRef.make<T3CodeImportStatus>({
    offerOpen: false,
    job: state.runningSince === undefined ? null : interrupted,
  });
  if (state.runningSince !== undefined) yield* forgetRunning;
  const setJob = (job: T3CodeImportJob | null) =>
    SubscriptionRef.update(status, (current) => ({ ...current, job }));
  const closeOffer = SubscriptionRef.update(status, (current) => ({
    ...current,
    offerOpen: false,
  }));

  // Once per server run, when the first client asks: T3 Code's folder is not looked at otherwise.
  const detect = yield* Effect.cached(
    Effect.gen(function* () {
      if (state.dismissedAt !== undefined || Object.keys(state.imports).length > 0) return;
      const folder = findT3CodeFolder(defaultUserdata, stateDir);
      if (folder === null || !holdsT3CodeProjects(folder)) return;
      yield* SubscriptionRef.update(status, (current) => ({ ...current, offerOpen: true }));
    }).pipe(
      Effect.catchCause((cause) => Effect.logWarning("Could not look for T3 Code", { cause })),
    ),
  );

  const openReader = Effect.fn("T3CodeImport.openReader")(function* (folder: T3CodeFolder) {
    const database = yield* snapshotDatabase(folder, stateDir, free);
    return yield* readSource(() => makeT3CodeReader(database));
  });

  const importedIds = sql<{ readonly id: string }>`
    SELECT thread_id AS id FROM orchestration_v2_projection_threads
    WHERE thread_id >= ${IMPORTED_THREAD_ID_PREFIX} AND thread_id < ${`${IMPORTED_THREAD_ID_PREFIX}~`}
  `.pipe(Effect.map((rows) => new Set(rows.map((row) => row.id))));

  const projectsHere = Effect.fn("T3CodeImport.projectsHere")(function* () {
    const shells = yield* projects.listShells();
    return new Map(
      shells.map((shell) => [normalizeProjectPathForComparison(shell.workspaceRoot), shell.id]),
    );
  });
  const pathKey = (workspaceRoot: string) =>
    normalizeProjectPathForComparison(path.resolve(workspaceRoot));

  /** T3 Code's folder for threads without a project; ours is somewhere else. */
  const isScratch = (folder: T3CodeFolder, project: SourceProject) =>
    pathKey(project.workspaceRoot) === pathKey(path.join(path.dirname(folder.userdata), "scratch"));

  const hereFor = Effect.fn("T3CodeImport.hereFor")(function* (
    folder: T3CodeFolder,
    project: SourceProject,
    here: ReadonlyMap<string, ProjectId>,
  ) {
    if (!isScratch(folder, project)) return here.get(pathKey(project.workspaceRoot));
    const root = yield* managedFolders.scratchRoot;
    return Option.isNone(root) ? undefined : here.get(pathKey(root.value));
  });

  const scanFolder = Effect.fn("T3CodeImport.scanFolder")(function* (folder: T3CodeFolder) {
    const reader = yield* openReader(folder);
    const source = yield* readSource(reader.overview);
    const imported = yield* importedIds;
    const here = yield* projectsHere();
    const rows: Array<T3CodeProject> = [];
    for (const project of source.projects) {
      const all = source.threads.filter((thread) => thread.projectId === project.id);
      const threads = all.filter((thread) => !imported.has(importedThreadId(thread.id))).length;
      if (all.length === 0 && isScratch(folder, project)) continue;
      const isHere = (yield* hereFor(folder, project, here)) !== undefined;
      rows.push({
        id: project.id,
        title: project.title,
        path: display(project.workspaceRoot),
        threads,
        state:
          threads === 0 && (isHere || all.length > 0)
            ? "upToDate"
            : isHere
              ? "here"
              : (yield* fs.exists(project.workspaceRoot).pipe(Effect.orElseSucceed(() => false)))
                ? "new"
                : "missing",
      });
    }
    const files = yield* readSettingsFiles(folder.userdata);
    return {
      kind: "found",
      data: {
        folder: display(folder.userdata),
        lastUsedAt: DateTime.formatIso(DateTime.makeUnsafe(lastUsedAt(folder))),
        projects: rows,
        settings: planServerSettings(files.server, yield* settingsService.getSettings).counts,
        shortcuts: (yield* shortcutPlan(files.keybindings)).counts,
        clientSettings: changedClientSettings(files.client),
        importedAt: state.imports[folder.userdata] ?? null,
      },
    } satisfies T3CodeScan;
  }, Effect.scoped);

  const shortcutPlan = Effect.fn("T3CodeImport.shortcutPlan")(function* (
    rules: Parameters<typeof planShortcuts>[0]["rules"],
  ) {
    const current = yield* keybindings.loadConfigState;
    return planShortcuts({
      rules,
      current: current.keybindings,
      isCommandShown: (command) => isProductKeybindingCommandShown(flags, command),
    });
  });

  const scan: T3CodeImport["Service"]["scan"] = Effect.fn("T3CodeImport.scan")(function* (input) {
    const asked =
      input.folder === undefined
        ? defaultUserdata
        : path.resolve(yield* expandHomePath(input.folder));
    const candidates =
      input.folder === undefined ? [asked, ...Object.keys(state.imports).toReversed()] : [asked];
    const folder = candidates
      .map((candidate) => findT3CodeFolder(candidate, stateDir))
      .find((found) => found !== null);
    if (folder === undefined) {
      return {
        kind: "notFound" as const,
        folder: input.folder ?? display(asked),
        picked: input.folder !== undefined,
      };
    }
    return yield* scanFolder(folder).pipe(
      Effect.catchCause((cause) =>
        Effect.gen(function* () {
          const error = Cause.squash(cause);
          yield* Effect.logWarning("Could not read T3 Code's data", { cause });
          const shown = display(folder.userdata);
          return isDiskFullError(error)
            ? {
                kind: "diskFull" as const,
                folder: shown,
                neededBytes: Math.ceil(error.neededBytes),
              }
            : {
                kind: "blocked" as const,
                folder: shown,
                reason: isUnreadable(error) ? error.reason : ("unreadable" as const),
              };
        }),
      ),
    );
  }, Effect.provideContext(fileContext));

  const projectFor = Effect.fn("T3CodeImport.projectFor")(function* (
    folder: T3CodeFolder,
    project: SourceProject,
    here: ReadonlyMap<string, ProjectId>,
  ) {
    const existing = yield* hereFor(folder, project, here);
    if (existing !== undefined) return { id: existing, joined: true };
    if (isScratch(folder, project)) {
      const scratch = yield* Effect.option(managedFolders.ensureScratchProject);
      if (Option.isSome(scratch)) return { id: scratch.value.projectId, joined: false };
    }
    const id = ProjectId.make(yield* crypto.uuidV4());
    yield* projects.create({
      commandId: CommandId.make(`t3-code-import:project:${id}`),
      projectId: id,
      title: project.title.trim() || path.basename(project.workspaceRoot),
      workspaceRoot: project.workspaceRoot,
      allowMissingWorkspaceRoot: true,
    });
    return { id, joined: false };
  });

  let progress = { done: 0, total: 0 };
  let publishedAt = 0;
  const report = Effect.fnUntraced(function* (
    step: Extract<T3CodeImportJob, { kind: "running" }>["step"],
    next: typeof progress,
  ) {
    const isStepStart = step !== "threads" || next.done === 0;
    progress = next;
    const now = yield* Clock.currentTimeMillis;
    if (!isStepStart && now - publishedAt < PROGRESS_INTERVAL_MS) return;
    publishedAt = now;
    yield* setJob({ kind: "running", step, ...next });
  });

  const run = Effect.fn("T3CodeImport.run")(function* (input: T3CodeImportStart) {
    yield* report("reading", { done: 0, total: 0 });
    const folder = findT3CodeFolder(path.resolve(yield* expandHomePath(input.folder)), stateDir);
    if (folder === null) return yield* new T3CodeUnreadableError({ reason: "unreadable" });
    const reader = yield* openReader(folder);
    const source = yield* readSource(reader.overview);
    const files = yield* readSettingsFiles(folder.userdata);
    const settings = yield* settingsService.getSettings;
    const imported = yield* importedIds;
    const picked = new Set(input.projectIds);
    const threads = source.threads
      .filter(
        (thread) => picked.has(thread.projectId) && !imported.has(importedThreadId(thread.id)),
      )
      .toSorted((left, right) => right.updatedAt.localeCompare(left.updatedAt));
    yield* report("reading", { done: 0, total: threads.length });

    const attachments = listAttachments(folder.userdata);
    const neededBytes = Math.ceil(
      (SPACE_FACTOR * databaseBytes(folder) + attachmentBytes(folder.userdata, attachments)) *
        (threads.length / Math.max(1, source.threads.length)),
    );
    if (free(stateDir) < neededBytes) return yield* new T3CodeDiskFullError({ neededBytes });

    const result = {
      projects: 0,
      joined: 0,
      threads: 0,
      archived: 0,
      failedThreads: 0,
      settings: 0,
      settingsKept: 0,
      shortcuts: 0,
      worktrees: 0,
      latestThreadId: null as ThreadId | null,
    };

    const here = yield* projectsHere();
    const targets = new Map<string, ProjectId>();
    for (const project of source.projects.filter(({ id }) => picked.has(id))) {
      const target = yield* projectFor(folder, project, here).pipe(
        Effect.tapCause((cause) =>
          Effect.logWarning("Could not add a project from T3 Code", { cause }),
        ),
        Effect.option,
      );
      if (Option.isNone(target)) continue;
      targets.set(project.id, target.value.id);
      result.projects += 1;
      if (target.value.joined) result.joined += 1;
    }

    const instances = isRecord(files.server.providerInstances)
      ? files.server.providerInstances
      : {};
    const kept = {
      ...settings.providerInstances,
      ...(input.settings ? importedInstances(files.server) : {}),
    };
    const instanceFor = (id: ProviderInstanceId) => {
      const entry = instances[id];
      return !Object.hasOwn(kept, id) && isRecord(entry) && typeof entry.driver === "string"
        ? ProviderInstanceId.make(entry.driver)
        : id;
    };
    const worktrees = path.join(path.dirname(folder.userdata), "worktrees");
    for (const [index, thread] of threads.entries()) {
      yield* report("threads", { done: index, total: threads.length });
      const threadId = importedThreadId(thread.id);
      const projectId = targets.get(thread.projectId);
      if (projectId === undefined) {
        result.failedThreads += 1;
        continue;
      }
      const copier = makeAttachmentCopier({
        attachments,
        userdata: folder.userdata,
        attachmentsDir,
        threadId,
      });
      const outcome = yield* Effect.gen(function* () {
        const content = yield* reader.readThread(thread, copier.rename);
        const events = importedThreadEvents({
          content,
          threadId,
          projectId,
          maxRuntimeMode: settingsService.managedPolicy?.limits?.maxRuntimeMode,
          instanceFor,
        });
        yield* Effect.promise(copier.copy);
        yield* eventSink.write({ events });
        progress = { done: index + 1, total: threads.length };
        return content.thread;
      }).pipe(
        Effect.tapCause(() => Effect.promise(copier.undo)),
        // Stop keeps whole threads only.
        Effect.uninterruptible,
        Effect.exit,
      );
      if (Exit.isFailure(outcome)) {
        if (isDiskFull(Cause.squash(outcome.cause))) {
          return yield* new T3CodeDiskFullError({ neededBytes });
        }
        yield* Effect.logWarning("Could not import a thread from T3 Code", {
          threadId: thread.id,
          cause: outcome.cause,
        });
        result.failedThreads += 1;
        continue;
      }
      const { archivedAt, worktreePath } = outcome.value;
      result.threads += 1;
      if (archivedAt !== null || isSettled(outcome.value)) result.archived += 1;
      else result.latestThreadId ??= threadId;
      if (worktreePath !== null && isSameOrInsideProjectPath(worktrees, worktreePath)) {
        result.worktrees += 1;
      }
    }

    yield* report("settings", { done: threads.length, total: threads.length });
    yield* importSettings(input, files, result);
    const at = DateTime.formatIso(yield* DateTime.now);
    const { [folder.userdata]: _previous, ...imports } = state.imports;
    yield* saveState({ ...state, imports: { ...imports, [folder.userdata]: at } });
    yield* closeOffer;
    return result;
  }, Effect.scoped);

  /** The threads are here by now, so settings that cannot be saved do not undo the import. */
  const importSettings = Effect.fn("T3CodeImport.importSettings")(function* (
    input: T3CodeImportStart,
    files: Effect.Success<ReturnType<typeof readSettingsFiles>>,
    result: { -readonly [Key in keyof T3CodeImportResult]: T3CodeImportResult[Key] },
  ) {
    if (input.settings) {
      result.settings = input.clientSettings.applied;
      result.settingsKept = input.clientSettings.kept;
      yield* Effect.gen(function* () {
        const plan = planServerSettings(files.server, yield* settingsService.getSettings);
        if (Object.keys(plan.patch).length > 0) yield* settingsService.updateSettings(plan.patch);
        result.settings += plan.counts.changed - plan.counts.keptHere;
        result.settingsKept += plan.counts.keptHere;
      }).pipe(
        Effect.catchCause((cause) =>
          Effect.logWarning("Could not import T3 Code's settings", { cause }),
        ),
      );
    }
    if (input.shortcuts) {
      yield* Effect.gen(function* () {
        const plan = yield* shortcutPlan(files.keybindings);
        for (const change of plan.changes) {
          if (change.type === "remove") {
            yield* keybindings.removeKeybindingRule(change.rule);
          } else {
            yield* keybindings.upsertKeybindingRule(change.rule);
            result.shortcuts += 1;
          }
        }
      }).pipe(
        Effect.catchCause((cause) =>
          Effect.logWarning("Could not import T3 Code's shortcuts", { cause }),
        ),
      );
    }
  });

  let running: { readonly fiber: Fiber.Fiber<void>; stopRequested: boolean } | null = null;
  const control = yield* Semaphore.make(1);

  const start: T3CodeImport["Service"]["start"] = Effect.fn("T3CodeImport.start")(function* (
    input,
  ) {
    if (running !== null) return;
    yield* saveState({ ...state, runningSince: DateTime.formatIso(yield* DateTime.now) });
    progress = { done: 0, total: 0 };
    yield* setJob({ kind: "running", step: "reading", ...progress });
    const job = run(input).pipe(
      Effect.provideContext(fileContext),
      Effect.onExit((exit) =>
        Effect.gen(function* () {
          if (Exit.isFailure(exit) && Cause.hasInterruptsOnly(exit.cause)) {
            // Without a Stop the server is shutting down: the next one reports the cut.
            if (running?.stopRequested !== true) return;
            yield* setJob({ kind: "stopped", ...progress });
          } else if (Exit.isSuccess(exit)) {
            yield* setJob({ kind: "done", result: exit.value });
          } else {
            const error = Cause.squash(exit.cause);
            yield* Effect.logWarning("The import from T3 Code did not finish", {
              cause: exit.cause,
            });
            yield* setJob(
              isDiskFullError(error)
                ? {
                    kind: "failed",
                    reason: "diskFull",
                    neededBytes: Math.ceil(error.neededBytes),
                  }
                : interrupted,
            );
          }
          running = null;
          yield* forgetRunning;
        }),
      ),
      Effect.ignoreCause,
    );
    running = { fiber: yield* Effect.forkIn(job, scope), stopRequested: false };
  }, control.withPermit);

  return T3CodeImport.of({
    watch: Stream.unwrap(Effect.as(detect, SubscriptionRef.changes(status))),
    scan,
    start,
    stop: Effect.suspend(() => {
      if (running === null) return Effect.void;
      running.stopRequested = true;
      return Fiber.interrupt(running.fiber);
    }).pipe(control.withPermit, Effect.withSpan("T3CodeImport.stop")),
    clear: SubscriptionRef.update(status, (current) =>
      current.job?.kind === "running" ? current : { ...current, job: null },
    ).pipe(Effect.withSpan("T3CodeImport.clear")),
    dismiss: Effect.gen(function* () {
      yield* saveState({ ...state, dismissedAt: DateTime.formatIso(yield* DateTime.now) });
      yield* closeOffer;
    }).pipe(Effect.withSpan("T3CodeImport.dismiss")),
  });
});

const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** Runs a synchronous read of the snapshot; what SQLite throws means the data is damaged. */
const readSource = <A>(read: () => A) =>
  Effect.try({
    try: read,
    catch: (cause) =>
      isUnreadable(cause) ? cause : new T3CodeUnreadableError({ reason: "unreadable", cause }),
  });

export const layerWith = (options: { readonly freeBytes: (directory: string) => number }) =>
  Layer.effect(T3CodeImport, make(options.freeBytes));
export const layer = layerWith({ freeBytes });
