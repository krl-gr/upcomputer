import {
  ARTIFACT_TAB_FAMILY,
  parseArtifactKey,
} from "@t3tools/tasks-client/artifacts/artifactKeys";

import { createTabTitles } from "../ui/tabTitles.ts";

export {
  ARTIFACT_TAB_FAMILY,
  artifactKey,
  type ArtifactRef,
  type ArtifactTarget,
  parseArtifactKey,
} from "@t3tools/tasks-client/artifacts/artifactKeys";

export const artifactTabTitles = createTabTitles("upcomputer:artifact-tab-titles:v1");

/** The artifact an open tab shows; null for any other tab, and until the artifact's title is known. */
export function artifactOfTabSurface(featureSurfaceId: string) {
  const family = `${ARTIFACT_TAB_FAMILY}:`;
  if (!featureSurfaceId.startsWith(family)) return null;
  const key = featureSurfaceId.slice(family.length);
  const ref = parseArtifactKey(key, null);
  const title = artifactTabTitles.read(key);
  return ref && title !== undefined ? { ...ref, title } : null;
}
