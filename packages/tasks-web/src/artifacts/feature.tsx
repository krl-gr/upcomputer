import { lazy, Suspense } from "react";
import { ShapesIcon } from "lucide-react";
import { msg } from "gt-react";

// As in the Tasks feature, nothing here may reach web state at module load.
import { defineExperimentalWebFeature } from "../../../../apps/web/src/product/WebFeature.ts";
import { ARTIFACT_TAB_FAMILY, artifactTabTitles } from "./artifactTabs.ts";

const LazyArtifactAutoOpen = lazy(() =>
  import("./ui/ArtifactAutoOpen.tsx").then((module) => ({ default: module.ArtifactAutoOpen })),
);
const LazyArtifactShareDialogHost = lazy(() =>
  import("./guest/ArtifactShareDialog.tsx").then((module) => ({
    default: module.ArtifactShareDialogHost,
  })),
);

function Coordinator() {
  return (
    <Suspense fallback={null}>
      <LazyArtifactAutoOpen />
      <LazyArtifactShareDialogHost />
    </Suspense>
  );
}

/** Artifacts, the sibling of Tasks: versioned pages and documents that bots keep. */
export const ARTIFACTS_WEB_FEATURE = defineExperimentalWebFeature({
  // Features sort by id: this one puts Artifacts after the task surfaces in the panel's + menu.
  id: "upcomputer.tasks.web.artifacts",
  version: 1,
  coordinator: Coordinator,
  rightPanelSurfaces: [
    {
      id: "artifacts",
      label: msg("Artifacts"),
      description: msg("Pages and documents your bots keep up to date."),
      shortcut: "I",
      icon: ShapesIcon,
      load: () => import("./ui/ArtifactsPanel.tsx"),
    },
  ],
  rightPanelTabFamilies: [
    {
      id: ARTIFACT_TAB_FAMILY,
      label: msg("Artifact"),
      title: artifactTabTitles.read,
      subscribeTitles: artifactTabTitles.subscribe,
      icon: ShapesIcon,
      load: () =>
        import("./ui/ArtifactsPanel.tsx").then((module) => ({ default: module.ArtifactTabPanel })),
    },
  ],
  routes: [{ id: "artifacts", path: "/artifacts", load: () => import("./ui/ArtifactsRoute.tsx") }],
  navigation: [
    { id: "artifacts", label: msg("Artifacts"), path: "/artifacts", order: 21, icon: ShapesIcon },
  ],
});
