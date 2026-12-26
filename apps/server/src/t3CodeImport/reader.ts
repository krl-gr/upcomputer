import type * as NodeSqlite from "node:sqlite";

import { RunId } from "@t3tools/contracts/baseSchemas";
import {
  isDelegatedAppThread,
  isListedThreadLineage,
  OrchestrationV2AppThreadJson,
  OrchestrationV2TurnItemJson,
  type OrchestrationV2AppThread,
  type OrchestrationV2Run,
  type OrchestrationV2TurnItem,
} from "@t3tools/contracts/orchestrationV2";
import { createOrchestrationV2TurnItemVisibility } from "@t3tools/shared/orchestrationV2Timeline";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Schema from "effect/Schema";

import {
  importedThread,
  type LegacyMessageRow,
  type LegacyThreadRow,
  messageEvents,
} from "../orchestration-v2/legacy/LegacyV1ThreadImporter.ts";
import { BUILD_MIGRATION_HEAD } from "../persistence/Migrations.ts";
import { T3CodeUnreadableError } from "./source.ts";

/*
 * Reads a snapshot of T3 Code's database with its own SQL instead of migrating it to this build:
 * only the columns named here have to exist, so a somewhat newer T3 Code can still be read.
 */

const V2_TABLES = {
  projection_projects: ["project_id", "title", "workspace_root", "deleted_at"],
  orchestration_v2_projection_threads: ["thread_id", "project_id", "payload_json", "deleted_at"],
  orchestration_v2_projection_turn_items: ["thread_id", "turn_item_id", "ordinal", "payload_json"],
  orchestration_v2_projection_runs: ["run_id", "thread_id", "ordinal", "status", "payload_json"],
  orchestration_v2_projection_run_attempts: ["run_id", "thread_id", "root_node_id", "status"],
};
const V1_TABLES = {
  projection_projects: V2_TABLES.projection_projects,
  projection_threads: ["thread_id", "project_id", "title", "created_at", "updated_at"],
  projection_thread_messages: ["message_id", "thread_id", "role", "text", "created_at"],
};

const LEGACY_ITEM_PREFIX = "migration:v1:turn-item:";
const MAX_FORK_DEPTH = 100;
const DECODES_PER_YIELD = 200;

export interface SourceProject {
  readonly id: string;
  readonly title: string;
  readonly workspaceRoot: string;
}

export interface SourceThread {
  readonly id: string;
  readonly projectId: string;
  readonly updatedAt: string;
  readonly legacy: boolean;
}

export interface SourceOverview {
  readonly projects: ReadonlyArray<SourceProject>;
  readonly threads: ReadonlyArray<SourceThread>;
}

export interface SourceThreadContent {
  readonly thread: OrchestrationV2AppThread;
  /** What the thread shows, with what a fork inherits from its source. */
  readonly items: ReadonlyArray<OrchestrationV2TurnItem>;
}

type Row = Record<string, NodeSqlite.SQLOutputValue>;
interface SourceRun {
  readonly id: RunId;
  readonly ordinal: number;
  readonly status: OrchestrationV2Run["status"];
  readonly startedAt: string | null;
  readonly completedAt: string | null;
}

const decodeThread = Schema.decodeUnknownEffect(OrchestrationV2AppThreadJson);
const decodeItem = Schema.decodeUnknownExit(OrchestrationV2TurnItemJson);
const CONVERSATION = new Set<unknown>(["user_message", "assistant_message"]);

const text = (value: NodeSqlite.SQLOutputValue | undefined) => (value == null ? "" : String(value));
const nullableText = (value: NodeSqlite.SQLOutputValue | undefined) =>
  value == null ? null : String(value);

/** Throws `T3CodeUnreadableError` when the snapshot lacks something the import needs. */
export function makeT3CodeReader(database: NodeSqlite.DatabaseSync) {
  const columnsByTable = new Map<string, ReadonlySet<string>>();
  const newer =
    Number(all("SELECT MAX(migration_id) AS head FROM effect_sql_migrations")[0]?.head) >
    BUILD_MIGRATION_HEAD;
  const hasV2 = columnsOf("orchestration_v2_projection_threads").size > 0;
  const hasV1 = supports(V1_TABLES);
  if (hasV2 ? !supports(V2_TABLES) : !hasV1) throw unreadable();

  function unreadable(cause?: unknown) {
    return new T3CodeUnreadableError({ reason: newer ? "newer" : "unreadable", cause });
  }

  function all(query: string, ...parameters: ReadonlyArray<string>): ReadonlyArray<Row> {
    return database.prepare(query).all(...parameters);
  }

  function columnsOf(table: string) {
    let columns = columnsByTable.get(table);
    if (columns === undefined) {
      columns = new Set(
        all("SELECT name FROM pragma_table_info(?)", table).map((row) => text(row.name)),
      );
      columnsByTable.set(table, columns);
    }
    return columns;
  }

  function supports(tables: Readonly<Record<string, ReadonlyArray<string>>>) {
    return Object.entries(tables).every(([table, columns]) =>
      columns.every((column) => columnsOf(table).has(column)),
    );
  }

  /** Reads `column` where this version has it. */
  function columnOr(table: string, column: string, fallback = "NULL") {
    return columnsOf(table).has(column) ? column : `${fallback} AS ${column}`;
  }

  function overview(): SourceOverview {
    const projects = all(
      "SELECT project_id, title, workspace_root FROM projection_projects WHERE deleted_at IS NULL ORDER BY title COLLATE NOCASE, project_id",
    ).map((row) => ({
      id: text(row.project_id),
      title: text(row.title),
      workspaceRoot: text(row.workspace_root),
    }));
    const known = new Set<string>();
    const threads: Array<SourceThread> = [];
    if (hasV2) {
      let unknown = 0;
      const rows = all(
        "SELECT thread_id, project_id, payload_json, deleted_at FROM orchestration_v2_projection_threads",
      );
      for (const row of rows) {
        const id = text(row.thread_id);
        known.add(id);
        if (row.deleted_at !== null) continue;
        const thread = parse(row.payload_json) as Partial<OrchestrationV2AppThread> | undefined;
        if (thread?.lineage === undefined) {
          unknown += 1;
          continue;
        }
        // Subagents, side chats and workflow steps live inside the thread that started them.
        if (
          !isListedThreadLineage(thread.lineage) ||
          isDelegatedAppThread({ lineage: thread.lineage, delegatedFrom: thread.delegatedFrom })
        ) {
          continue;
        }
        threads.push({
          id,
          projectId: text(row.project_id),
          updatedAt: String(thread.updatedAt),
          legacy: false,
        });
      }
      if (unknown > 0 && threads.length === 0) throw unreadable();
    }
    if (hasV1) {
      const rows = all(
        `SELECT thread_id, project_id, updated_at, ${columnOr("projection_threads", "deleted_at")} FROM projection_threads`,
      );
      for (const row of rows) {
        if (row.deleted_at !== null || known.has(text(row.thread_id))) continue;
        threads.push({
          id: text(row.thread_id),
          projectId: text(row.project_id),
          updatedAt: text(row.updated_at),
          legacy: true,
        });
      }
    }
    return { projects, threads };
  }

  /** `rewrite` edits each stored text before it is decoded, such as to rename attachments. */
  const readThread = Effect.fn("T3CodeReader.readThread")(function* (
    source: SourceThread,
    rewrite: (stored: string) => string,
  ) {
    if (source.legacy) {
      const now = yield* DateTime.now;
      const [row] = legacyThreadRows(source.id);
      if (row === undefined) return yield* unreadable();
      return {
        thread: importedThread(row, now),
        items: legacyItems(source.id, rewrite, now),
      } satisfies SourceThreadContent;
    }
    const thread = yield* readThreadRow(source.id);
    return {
      thread,
      items: yield* visibleItems(thread, rewrite, 0),
    } satisfies SourceThreadContent;
  });

  function readThreadRow(threadId: string) {
    const [row] = all(
      "SELECT payload_json FROM orchestration_v2_projection_threads WHERE thread_id = ?",
      threadId,
    );
    return decodeThread(parse(row?.payload_json)).pipe(
      Effect.mapError((cause) => unreadable(cause)),
    );
  }

  const visibleItems: (
    thread: OrchestrationV2AppThread,
    rewrite: (stored: string) => string,
    depth: number,
  ) => Effect.Effect<ReadonlyArray<OrchestrationV2TurnItem>, T3CodeUnreadableError> = Effect.fn(
    "T3CodeReader.visibleItems",
  )(function* (thread, rewrite, depth) {
    const runs = readRuns(thread.id);
    const items = yield* readItems(thread, rewrite);
    const visible = items.filter(
      createOrchestrationV2TurnItemVisibility({ runs, attempts: readAttempts(thread.id), items }),
    );
    const inherited = yield* inheritedItems(thread, rewrite, depth);
    return [...inherited, ...visible];
  });

  const inheritedItems = Effect.fn("T3CodeReader.inheritedItems")(function* (
    fork: OrchestrationV2AppThread,
    rewrite: (stored: string) => string,
    depth: number,
  ): Effect.fn.Return<ReadonlyArray<OrchestrationV2TurnItem>, T3CodeUnreadableError> {
    const { forkedFrom } = fork;
    if (forkedFrom?.type !== "run" || fork.lineage.sideChat === true) return [];
    if (depth >= MAX_FORK_DEPTH) return [];
    const [stored] = all(
      "SELECT thread_id FROM orchestration_v2_projection_threads WHERE thread_id = ?",
      forkedFrom.threadId,
    );
    // T3 Code itself shows such a fork without its history.
    if (stored === undefined) return [];
    const source = yield* readThreadRow(forkedFrom.threadId);
    const runs = readRuns(source.id);
    const last = runs.find((run) => run.id === forkedFrom.runId);
    if (last === undefined) return [];
    const members = forkRunIds(fork, runs, last.ordinal);
    const items = yield* readItems(source, rewrite);
    const attempts = readAttempts(source.id);
    const cancelled = new Set(
      attempts.filter((attempt) => attempt.status === "cancelled").map(({ runId }) => runId),
    );
    const isVisible = createOrchestrationV2TurnItemVisibility({
      // The fork was made while these runs still counted, so a later rewind does not hide them.
      runs: runs.flatMap((run) =>
        run.status !== "rolled_back"
          ? [run]
          : cancelled.has(run.id)
            ? [{ ...run, status: "cancelled" as const }]
            : [],
      ),
      attempts,
      items,
    });
    return [
      ...(yield* inheritedItems(source, rewrite, depth + 1)),
      ...items.filter(
        (item) =>
          isVisible(item) &&
          (item.runId === null ? source.historyOrigin === "v1_import" : members.has(item.runId)),
      ),
    ];
  });

  function forkRunIds(
    fork: OrchestrationV2AppThread,
    runs: ReadonlyArray<SourceRun>,
    lastOrdinal: number,
  ): ReadonlySet<string> {
    const [row] = all(
      `SELECT ${columnOr("orchestration_v2_projection_threads", "fork_run_ids_json")} FROM orchestration_v2_projection_threads WHERE thread_id = ?`,
      fork.id,
    );
    const stored = parse(row?.fork_run_ids_json);
    if (Array.isArray(stored)) return new Set(stored.map(String));
    const forkedAt = DateTime.toEpochMillis(fork.createdAt);
    return new Set(
      runs
        .filter(
          (run) =>
            run.ordinal <= lastOrdinal &&
            !(
              run.status === "rolled_back" &&
              run.completedAt !== null &&
              Date.parse(run.completedAt) < forkedAt
            ),
        )
        .map((run) => run.id),
    );
  }

  function readRuns(threadId: string): ReadonlyArray<SourceRun> {
    return all(
      `SELECT run_id, ordinal, status,
         json_extract(payload_json, '$.startedAt') AS started_at,
         json_extract(payload_json, '$.completedAt') AS completed_at
       FROM orchestration_v2_projection_runs WHERE thread_id = ? ORDER BY ordinal`,
      threadId,
    ).map((row) => ({
      id: RunId.make(text(row.run_id)),
      ordinal: Number(row.ordinal),
      status: row.status as SourceRun["status"],
      startedAt: nullableText(row.started_at),
      completedAt: nullableText(row.completed_at),
    }));
  }

  function readAttempts(threadId: string) {
    return all(
      "SELECT run_id, root_node_id, status FROM orchestration_v2_projection_run_attempts WHERE thread_id = ?",
      threadId,
    ).map(
      (row) =>
        ({ runId: row.run_id, rootNodeId: row.root_node_id, status: row.status }) as unknown as {
          readonly runId: RunId;
          readonly rootNodeId: never;
          readonly status: "superseded" | "cancelled";
        },
    );
  }

  const readItems = Effect.fn("T3CodeReader.items")(function* (
    thread: OrchestrationV2AppThread,
    rewrite: (stored: string) => string,
  ) {
    const rows = all(
      "SELECT payload_json FROM orchestration_v2_projection_turn_items WHERE thread_id = ? ORDER BY ordinal, turn_item_id",
      thread.id,
    );
    const items: Array<OrchestrationV2TurnItem> = [];
    let skipped = 0;
    for (const [index, row] of rows.entries()) {
      if (index % DECODES_PER_YIELD === DECODES_PER_YIELD - 1) yield* Effect.yieldNow;
      const value = parse(rewrite(text(row.payload_json)));
      const item = decodeItem(value);
      if (Exit.isSuccess(item)) {
        items.push(item.value);
      } else if (CONVERSATION.has((value as { readonly type?: unknown } | undefined)?.type)) {
        return yield* unreadable(item.cause);
      } else {
        skipped += 1;
      }
    }
    if (skipped > 0) {
      yield* Effect.logWarning("Some T3 Code tool calls are unknown here and were left out", {
        threadId: thread.id,
        skipped,
      });
    }
    return withUntranscribedMessages(thread, items, rewrite, yield* DateTime.now);
  });

  // T3 Code moves a v1 thread's messages to v2 when the thread is first opened, so a thread
  // nobody opened since the upgrade still has most of them only in the v1 tables.
  function withUntranscribedMessages(
    thread: OrchestrationV2AppThread,
    items: ReadonlyArray<OrchestrationV2TurnItem>,
    rewrite: (stored: string) => string,
    now: DateTime.Utc,
  ) {
    if (thread.historyOrigin !== "v1_import" || !hasV1) return items;
    const legacy = legacyItems(thread.id, rewrite, now);
    const transcribed = items.filter((item) => item.id.startsWith(LEGACY_ITEM_PREFIX));
    return legacy.length <= transcribed.length
      ? items
      : [...legacy, ...items.filter((item) => !item.id.startsWith(LEGACY_ITEM_PREFIX))];
  }

  function legacyThreadRows(threadId: string) {
    const column = (name: string, fallback?: string) =>
      columnOr("projection_threads", name, fallback);
    const pullRequests = columnsOf("projection_thread_pull_requests").has("stack_json")
      ? `(SELECT json_group_array(json_object('host', host, 'repository', repository, 'number', number, 'url', url, 'source', source, 'linkedAt', linked_at, 'snapshot', json(snapshot_json), 'stack', json(stack_json)))
          FROM projection_thread_pull_requests AS link WHERE link.thread_id = projection_threads.thread_id)`
      : "'[]'";
    return all(
      `SELECT thread_id, project_id, title, created_at, updated_at,
         ${column("model_selection_json")}, ${column("runtime_mode", "''")},
         ${column("interaction_mode", "''")}, ${column("branch")}, ${column("worktree_path")},
         ${column("archived_at")}, ${column("settled_override")}, ${column("settled_at")},
         ${column("unsettled_at")}, ${column("snoozed_until")}, ${column("snoozed_at")},
         ${column("pinned_at")}, ${column("auto_settle_disabled_at")}, ${column("pin_order_key")},
         ${column("linked_pull_request_json")}, ${column("branch_pull_request_json")},
         ${column("active_order_key")}, ${column("deleted_at")},
         ${pullRequests} AS pull_requests_json
       FROM projection_threads WHERE thread_id = ?`,
      threadId,
    ) as unknown as ReadonlyArray<LegacyThreadRow>;
  }

  function legacyItems(threadId: string, rewrite: (stored: string) => string, now: DateTime.Utc) {
    const column = (name: string, fallback?: string) =>
      columnOr("projection_thread_messages", name, fallback);
    const rows = all(
      `SELECT message_id, thread_id, role, text, created_at, ${column("updated_at", "created_at")},
         ${column("attachments_json")}, ${column("context_json")}, ${column("is_streaming", "0")}
       FROM projection_thread_messages
       WHERE thread_id = ? AND role IN ('user', 'assistant') ORDER BY created_at, message_id`,
      threadId,
    ) as unknown as ReadonlyArray<Omit<LegacyMessageRow, "ordinal">>;
    return rows.flatMap((row, index) =>
      messageEvents(
        {
          ...row,
          text: rewrite(row.text),
          attachments_json: row.attachments_json === null ? null : rewrite(row.attachments_json),
          ordinal: index + 1,
        },
        now,
      ).flatMap((event) => (event.type === "turn-item.updated" ? [event.payload] : [])),
    );
  }

  return { overview, readThread };
}
export type T3CodeReader = ReturnType<typeof makeT3CodeReader>;

function parse(json: NodeSqlite.SQLOutputValue | undefined): unknown {
  if (typeof json !== "string") return undefined;
  try {
    return JSON.parse(json);
  } catch {
    return undefined;
  }
}
