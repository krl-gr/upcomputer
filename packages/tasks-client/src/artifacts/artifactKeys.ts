import { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { ArtifactId } from "@t3tools/tasks-contracts/v1";

/** The tab family of an artifact's own tab beside a chat: `artifacts.artifact:<artifactKey>`. */
export const ARTIFACT_TAB_FAMILY = "artifacts.artifact";

export interface ArtifactRef {
  readonly environmentId: EnvironmentId;
  readonly id: ArtifactId;
}

export interface ArtifactTarget extends ArtifactRef {
  /** Null follows the latest. */
  readonly version: number | null;
}

/** Names an artifact across environments: its tab, and the page's `artifact` parameter. */
export const artifactKey = (ref: ArtifactRef) => `${ref.environmentId}:${ref.id}`;

/** A key without an environment, as in a link written by hand, means `fallback`'s artifact. */
export function parseArtifactKey(key: string, fallback: EnvironmentId | null): ArtifactRef | null {
  const colon = key.lastIndexOf(":");
  const environmentId = colon > 0 ? EnvironmentId.make(key.slice(0, colon)) : fallback;
  const id = key.slice(colon + 1);
  return environmentId === null || id === "" ? null : { environmentId, id: ArtifactId.make(id) };
}

/**
 * The version each open artifact shows; without an entry it follows the latest. Kept by the id
 * alone: a link picks the version before it is known which computer has the artifact.
 */
export function createShownVersions() {
  const versions = new Map<ArtifactId, number>();
  const listeners = new Set<() => void>();
  return {
    read: (ref: ArtifactRef): number | null => versions.get(ref.id) ?? null,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    show: (ref: ArtifactRef, version: number | null) => {
      if (version === null) versions.delete(ref.id);
      else versions.set(ref.id, version);
      for (const listener of listeners) listener();
    },
  };
}
