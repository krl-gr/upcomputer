import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { Artifact } from "@t3tools/tasks-contracts/v1";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";

import type { TasksWebAccess } from "../rpc/index.ts";
import type { ArtifactChat, ArtifactList, createArtifactStore } from "./artifactStore.ts";
import type { Loaded } from "./keyedLoads.ts";

/** An artifact with the environment it lives in. */
export interface ScopedArtifact extends Artifact {
  readonly environmentId: EnvironmentId;
}

/** The chat a message from the artifact goes to: the one beside it, or else the one it came from. */
export function artifactChat<Chat>(
  { environmentId, sourceThreadId }: ScopedArtifact,
  beside: ArtifactChat | null,
  read: (ref: ArtifactChat) => Chat | null,
): Chat | null {
  const shown = beside && read(beside);
  if (shown || sourceThreadId === null) return shown;
  return read({ environmentId, threadId: sourceThreadId });
}

export interface ScopedArtifactList extends ArtifactList {
  readonly artifacts: ReadonlyArray<ScopedArtifact>;
}

const UNSUPPORTED: ArtifactList = {
  artifacts: [],
  loaded: true,
  failed: false,
  unsupported: true,
};
const FAILED: ArtifactList = { ...UNSUPPORTED, loaded: false, failed: true, unsupported: false };

/** The environments' lists as one store: each starts once its server is known to have Tasks. */
export function createArtifactListsSource(
  options: {
    readonly store: ReturnType<typeof createArtifactStore>;
    readonly readAccess: (environmentId: EnvironmentId) => TasksWebAccess;
    readonly subscribeAccess: (listener: () => void) => () => void;
  },
  environmentIds: ReadonlyArray<EnvironmentId>,
) {
  const { store, readAccess, subscribeAccess } = options;
  let sources: ReadonlyArray<ArtifactList> = [];
  let merged: ScopedArtifactList | undefined;
  return {
    subscribe: (listener: () => void) => {
      const stops = new Map<EnvironmentId, () => void>();
      const start = () => {
        for (const environmentId of environmentIds)
          if (!stops.has(environmentId) && readAccess(environmentId).canReadTasks)
            stops.set(environmentId, store.subscribeList(environmentId, listener));
        listener();
      };
      const stopAccess = subscribeAccess(start);
      start();
      return () => {
        stopAccess();
        for (const stop of stops.values()) stop();
      };
    },
    read: (): ScopedArtifactList => {
      const next = environmentIds.map((environmentId) => {
        const { availability } = readAccess(environmentId);
        if (availability === "unavailable") return UNSUPPORTED;
        return availability === "failed" ? FAILED : store.readList(environmentId);
      });
      if (merged && next.every((list, index) => list === sources[index])) return merged;
      sources = next;
      merged = {
        artifacts: next.flatMap((list, index) =>
          list.artifacts.map((artifact) => ({
            ...artifact,
            environmentId: environmentIds[index]!,
          })),
        ),
        loaded: next.every((list) => list.loaded || list.failed),
        failed: next.some((list) => list.failed),
        unsupported: next.length > 0 && next.every((list) => list.unsupported),
      };
      return merged;
    },
  };
}

/** `all` with the artifacts of `chat` that it lacks because the server cuts a long list. */
export function withChatArtifacts(
  all: ScopedArtifactList,
  chat: ArtifactChat,
  own: Loaded<ReadonlyArray<Artifact>>,
): ScopedArtifactList {
  const { environmentId } = chat;
  const listed = new Set(
    all.artifacts.filter((entry) => entry.environmentId === environmentId).map(({ id }) => id),
  );
  const missing = (own.value ?? []).filter(({ id }) => !listed.has(id));
  return {
    ...all,
    artifacts: [...all.artifacts, ...missing.map((artifact) => ({ ...artifact, environmentId }))],
    loaded: all.loaded && (own.value !== undefined || own.failed),
    failed: all.failed || own.failed,
  };
}

export const ArtifactFilters = Schema.Struct({
  tags: Schema.Array(Schema.String),
  archived: Schema.Boolean,
  /** Only what the chat beside the list made. Filters stored before this existed lack it. */
  thisChat: Schema.Boolean.pipe(Schema.withDecodingDefault(Effect.succeed(false))),
});
export type ArtifactFilters = typeof ArtifactFilters.Type;
export const DEFAULT_ARTIFACT_FILTERS: ArtifactFilters = {
  tags: [],
  archived: false,
  thisChat: false,
};

/** Pictures or rows. */
export const ArtifactListView = Schema.Literals(["grid", "list"]);
export type ArtifactListView = typeof ArtifactListView.Type;

/** The artifacts that match, last changed first. `chat` is the one the list is beside, if any. */
export function matchingArtifacts(
  artifacts: ReadonlyArray<ScopedArtifact>,
  filters: ArtifactFilters,
  query: string,
  chat: ArtifactChat | null,
): ReadonlyArray<ScopedArtifact> {
  const only = filters.thisChat ? chat : null;
  const words = query.trim().toLowerCase();
  return (
    artifacts
      .filter(
        (artifact) =>
          (filters.archived || artifact.archivedAt === null) &&
          (only === null ||
            (artifact.sourceThreadId === only.threadId &&
              artifact.environmentId === only.environmentId)) &&
          filters.tags.every((tag) => artifact.tags.includes(tag)) &&
          `${artifact.title} ${artifact.tags.join(" ")}`.toLowerCase().includes(words),
      )
      // The phone's engine has no `toSorted`; the filter above already made a new array.
      .sort((left, right) => right.lastChange.createdAt.localeCompare(left.lastChange.createdAt))
  );
}

export type ArtifactListStatus = "loading" | "failed" | "empty" | "no-match" | "ready";

/**
 * What the list says when `shown`, its artifacts that match, has none. `narrowed` is whether a
 * filter or a search holds some back; without one, archived artifacts alone leave the list empty.
 */
export function artifactListStatus(
  all: ScopedArtifactList,
  shown: ReadonlyArray<ScopedArtifact>,
  narrowed: boolean,
): ArtifactListStatus {
  if (shown.length > 0) return "ready";
  if (!all.loaded) return "loading";
  if (all.failed) return "failed";
  return narrowed && all.artifacts.length > 0 ? "no-match" : "empty";
}

/** Every tag in use, whatever the filters. */
export const artifactTags = (artifacts: ReadonlyArray<ScopedArtifact>): ReadonlyArray<string> =>
  [...new Set(artifacts.flatMap((artifact) => artifact.tags))].sort();
