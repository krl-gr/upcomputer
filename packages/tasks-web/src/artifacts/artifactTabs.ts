import { createTabTitles } from "../ui/tabTitles.ts";

export {
  ARTIFACT_TAB_FAMILY,
  artifactKey,
  type ArtifactRef,
  type ArtifactTarget,
  parseArtifactKey,
} from "@t3tools/tasks-client/artifacts/artifactKeys";

export const artifactTabTitles = createTabTitles("upcomputer:artifact-tab-titles:v1");
