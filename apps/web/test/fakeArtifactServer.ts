// A Tasks server that keeps artifacts in memory. The app's own Tasks client and artifact store
// talk to it, so a test drives what a bot does and reads what the server was told.
import { ProjectId, type ThreadId } from "@t3tools/contracts/baseSchemas";
import {
  type Artifact,
  ARTIFACTS_RPC_METHODS,
  type ArtifactChange,
  ArtifactConflict,
  ArtifactId,
  type ArtifactKind,
  type ArtifactVersion,
  TaskError,
  TASKS_RPC_METHODS,
} from "@t3tools/tasks-contracts/v1";
import * as Effect from "effect/Effect";
import * as Queue from "effect/Queue";
import * as Stream from "effect/Stream";

import { __setTasksServerForTests } from "../../../packages/tasks-web/src/environmentApi";

const PIXEL =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
const BOT = { kind: "bot", id: "bot:1", name: "Growth" } as const;
const PERSON = { kind: "user", id: null, name: "You" } as const;

const patchedState = (version: ArtifactVersion, patch: Record<string, unknown>) => ({
  ...version,
  state: JSON.stringify({ ...JSON.parse(version.state ?? "{}"), ...patch }),
});

interface Stored {
  artifact: Artifact;
  readonly versions: ArtifactVersion[];
  readonly unlisted: boolean;
}

export interface FakeArtifactInput {
  readonly id: string;
  readonly title: string;
  readonly kind?: ArtifactKind;
  readonly content?: string;
  readonly data?: string;
  readonly tags?: ReadonlyArray<string>;
  readonly threadId?: ThreadId;
  /** Bundled PNG files, all the same pixel. */
  readonly images?: ReadonlyArray<string>;
  readonly archived?: boolean;
  /** Left out of the full list, as an artifact past its limit is; its chat's list has it. */
  readonly unlisted?: boolean;
}

export function installFakeArtifactServer() {
  const stored = new Map<string, Stored>();
  const subscribers = new Set<Queue.Queue<ArtifactChange>>();
  let sequence = 0;
  let clock = Date.parse("2026-12-01T00:00:00.000Z");
  const tick = () => new Date((clock += 60_000)).toISOString();

  const publish = (change: Omit<ArtifactChange, "sequence">) => {
    sequence += 1;
    for (const queue of subscribers) Queue.offerUnsafe(queue, { ...change, sequence });
  };
  const find = (id: string) => {
    const entry = stored.get(id);
    return entry
      ? Effect.succeed(entry)
      : Effect.fail(
          new TaskError({ message: "There is no such artifact.", code: "artifact_not_found" }),
        );
  };
  const add = (
    entry: Stored,
    next: Pick<ArtifactVersion, "author" | "summary"> & Partial<ArtifactVersion>,
  ) => {
    const last = entry.versions.at(-1);
    const version: ArtifactVersion = {
      artifactId: entry.artifact.id,
      version: entry.versions.length + 1,
      createdAt: tick(),
      content: last?.content ?? "",
      data: last?.data ?? null,
      state: last?.state ?? null,
      assets: last?.assets ?? [],
      ...next,
    };
    entry.versions.push(version);
    entry.artifact = {
      ...entry.artifact,
      currentVersion: version.version,
      updatedAt: version.createdAt,
      lastChange: {
        author: version.author,
        summary: version.summary,
        createdAt: version.createdAt,
      },
    };
    return entry.artifact;
  };

  const versionOf = Effect.fnUntraced(function* (input: { id: string; version: number }) {
    const entry = yield* find(input.id);
    const version = entry.versions[input.version - 1];
    return version ?? (yield* new TaskError({ message: "There is no such version." }));
  });

  const handlers: Record<string, unknown> = {
    [TASKS_RPC_METHODS.subscribe]: () => Stream.never,
    [TASKS_RPC_METHODS.runCounts]: () => Effect.succeed({ runCounts: [] }),
    [ARTIFACTS_RPC_METHODS.list]: ({ sourceThreadId }: { sourceThreadId?: ThreadId }) =>
      Effect.sync(() =>
        [...stored.values()]
          .filter((entry) =>
            sourceThreadId === undefined
              ? !entry.unlisted
              : entry.artifact.sourceThreadId === sourceThreadId,
          )
          .map((entry) => entry.artifact),
      ),
    [ARTIFACTS_RPC_METHODS.get]: (input: { id: string }) =>
      Effect.map(find(input.id), (entry) => entry.artifact),
    [ARTIFACTS_RPC_METHODS.asset]: () => Effect.succeed({ mediaType: "image/png", base64: PIXEL }),
    [ARTIFACTS_RPC_METHODS.getVersion]: versionOf,
    [ARTIFACTS_RPC_METHODS.listVersions]: (input: { id: string }) =>
      Effect.map(find(input.id), (entry) => entry.versions.toReversed()),
    [ARTIFACTS_RPC_METHODS.update]: Effect.fnUntraced(function* (input: {
      id: string;
      baseVersion: number;
      title: string;
    }) {
      const entry = yield* find(input.id);
      entry.artifact = { ...entry.artifact, title: input.title, updatedAt: tick() };
      publish({ kind: "changed", artifactIds: [entry.artifact.id] });
      return entry.artifact;
    }),
    [ARTIFACTS_RPC_METHODS.restoreVersion]: Effect.fnUntraced(function* (input: {
      id: string;
      version: number;
      baseVersion: number;
    }) {
      const entry = yield* find(input.id);
      const { currentVersion, id } = entry.artifact;
      const current = yield* versionOf({ id, version: currentVersion });
      if (input.baseVersion !== currentVersion)
        return yield* new ArtifactConflict({
          artifactId: id,
          baseVersion: input.baseVersion,
          currentVersion,
          content: current.content,
          data: current.data,
        });
      const { content, data, state } = yield* versionOf(input);
      const summary = `Restored v${input.version}`;
      const artifact = add(entry, { content, data, state, summary, author: PERSON });
      publish({ kind: "changed", artifactIds: [id] });
      return artifact;
    }),
    [ARTIFACTS_RPC_METHODS.updateState]: Effect.fnUntraced(function* (input: {
      id: string;
      version: number;
      patch: Record<string, unknown>;
      latest?: boolean;
    }) {
      const entry = yield* find(input.id);
      const latest = input.latest ? entry.versions.length : input.version;
      for (const number of new Set([input.version, latest])) {
        const version = yield* versionOf({ id: input.id, version: number });
        entry.versions[number - 1] = patchedState(version, input.patch);
      }
    }),
    [ARTIFACTS_RPC_METHODS.setArchived]: Effect.fnUntraced(function* (input: {
      id: string;
      archived: boolean;
    }) {
      const entry = yield* find(input.id);
      entry.artifact = { ...entry.artifact, archivedAt: input.archived ? tick() : null };
      publish({ kind: "changed", artifactIds: [entry.artifact.id] });
      return entry.artifact;
    }),
    [ARTIFACTS_RPC_METHODS.thumbnail]: () =>
      Effect.succeed({ mediaType: "image/png", base64: PIXEL }),
    [ARTIFACTS_RPC_METHODS.subscribe]: () =>
      Stream.unwrap(
        Effect.gen(function* () {
          const queue = yield* Queue.unbounded<ArtifactChange>();
          subscribers.add(queue);
          yield* Effect.addFinalizer(() => Effect.sync(() => subscribers.delete(queue)));
          yield* Queue.offer(queue, { kind: "sync", sequence, artifactIds: [] });
          return Stream.fromQueue(queue);
        }),
      ),
  };
  // The rest of Tasks stays unanswered, like a server that has not replied yet.
  const client = new Proxy(handlers, {
    get: (target, method: string) => target[method] ?? (() => Effect.never),
  });
  const connection = __setTasksServerForTests((execute) =>
    Effect.runPromise(execute(client as never)),
  );

  return {
    [Symbol.dispose]: () => connection[Symbol.dispose](),
    /** Whether the app is listening for changes. */
    watched: () => subscribers.size > 0,
    /** A bot makes an artifact, from `threadId` when given. */
    create: (input: FakeArtifactInput) => {
      const createdAt = tick();
      const id = ArtifactId.make(input.id);
      const entry: Stored = {
        artifact: {
          id,
          projectId: ProjectId.make("project-render"),
          title: input.title,
          tags: input.tags ?? [],
          kind: input.kind ?? "html",
          currentVersion: 1,
          createdBy: BOT,
          sourceThreadId: input.threadId ?? null,
          sourceRunId: null,
          archivedAt: input.archived ? createdAt : null,
          createdAt,
          updatedAt: createdAt,
          lastChange: { author: BOT, summary: "", createdAt },
        },
        versions: [],
        unlisted: input.unlisted ?? false,
      };
      add(entry, {
        author: BOT,
        summary: "First version",
        content: input.content ?? "",
        data: input.data ?? null,
        assets: (input.images ?? []).map((name) => ({
          name,
          mediaType: "image/png",
          size: 1,
          hash: name,
        })),
      });
      stored.set(id, entry);
      publish({
        kind: "changed",
        artifactIds: [id],
        created: { artifactId: id, threadId: input.threadId ?? null, title: input.title },
      });
      return id;
    },
    /** A bot saves the next version. */
    update: (
      id: ArtifactId,
      next: { readonly content?: string; readonly data?: string; readonly summary: string },
    ) => {
      const entry = stored.get(id);
      if (!entry) throw new Error(`No artifact ${id}`);
      add(entry, { ...next, author: BOT });
      publish({ kind: "changed", artifactIds: [id] });
    },
    artifact: (id: ArtifactId): Artifact | undefined => stored.get(id)?.artifact,
    versions: (id: ArtifactId): ReadonlyArray<ArtifactVersion> => stored.get(id)?.versions ?? [],
  };
}
