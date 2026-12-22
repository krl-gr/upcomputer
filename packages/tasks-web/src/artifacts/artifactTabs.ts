import { EnvironmentId } from "@t3tools/contracts";
import { ArtifactId } from "@t3tools/tasks-contracts/v1";

import { createTabTitles } from "../ui/tabTitles.ts";

/** The right-panel tab family of an artifact's own tab: `artifacts.artifact:<artifactKey>`. */
export const ARTIFACT_TAB_FAMILY = "artifacts.artifact";

export const artifactTabTitles = createTabTitles("upcomputer:artifact-tab-titles:v1");

export interface ArtifactRef {
  readonly environmentId: EnvironmentId;
  readonly id: ArtifactId;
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
