import type { EnvironmentId } from "@t3tools/contracts";
import type { Artifact } from "@t3tools/tasks-contracts/v1";
import * as Schema from "effect/Schema";

import type { TasksWebAccess } from "../rpc/index.ts";
import type { ArtifactList, createArtifactStore } from "./artifactStore.ts";

/** An artifact with the environment it lives in. */
export interface ScopedArtifact extends Artifact {
  readonly environmentId: EnvironmentId;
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
      const next = environmentIds.map((environmentId) =>
        readAccess(environmentId).availability === "unavailable"
          ? UNSUPPORTED
          : store.readList(environmentId),
      );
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

export const ArtifactFilters = Schema.Struct({
  tags: Schema.Array(Schema.String),
  archived: Schema.Boolean,
});
export type ArtifactFilters = typeof ArtifactFilters.Type;
export const DEFAULT_ARTIFACT_FILTERS: ArtifactFilters = { tags: [], archived: false };

/** Pictures or rows. */
export const ArtifactListView = Schema.Literals(["grid", "list"]);
export type ArtifactListView = typeof ArtifactListView.Type;

/** The artifacts that match, last changed first. */
export function matchingArtifacts(
  artifacts: ReadonlyArray<ScopedArtifact>,
  filters: ArtifactFilters,
  query: string,
): ReadonlyArray<ScopedArtifact> {
  const words = query.trim().toLowerCase();
  return (
    artifacts
      .filter(
        (artifact) =>
          (filters.archived || artifact.archivedAt === null) &&
          filters.tags.every((tag) => artifact.tags.includes(tag)) &&
          `${artifact.title} ${artifact.tags.join(" ")}`.toLowerCase().includes(words),
      )
      // The phone's engine has no `toSorted`; the filter above already made a new array.
      .sort((left, right) => right.lastChange.createdAt.localeCompare(left.lastChange.createdAt))
  );
}

export type ArtifactListStatus = "loading" | "failed" | "empty" | "no-match" | "ready";

/** What the list says when `shown`, its artifacts that match, has none. */
export function artifactListStatus(
  all: ScopedArtifactList,
  shown: ReadonlyArray<ScopedArtifact>,
): ArtifactListStatus {
  if (shown.length > 0) return "ready";
  if (!all.loaded) return "loading";
  if (all.failed) return "failed";
  return all.artifacts.length > 0 ? "no-match" : "empty";
}

/** Every tag in use, whatever the filters. */
export const artifactTags = (artifacts: ReadonlyArray<ScopedArtifact>): ReadonlyArray<string> =>
  [...new Set(artifacts.flatMap((artifact) => artifact.tags))].sort();
