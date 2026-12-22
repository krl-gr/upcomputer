import { ShapesIcon } from "lucide-react";
import { msg } from "gt-react";

import { defineExperimentalWebFeature } from "../../../../apps/web/src/product/WebFeature.ts";
import { subscribeArtifacts } from "./prototype/store.ts";
import { ARTIFACT_TAB_FAMILY, artifactTabTitle } from "./ui/openArtifact.ts";

/**
 * Artifacts, the sibling of Tasks: versioned pages and documents that bots keep.
 * Design prototype: the data is `prototype/`, everything under `ui/` is meant to stay.
 */
export const ARTIFACTS_WEB_FEATURE = defineExperimentalWebFeature({
  // Features sort by id: this one puts Artifacts after the task surfaces in the panel's + menu.
  id: "upcomputer.tasks.web.artifacts",
  version: 1,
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
      title: artifactTabTitle,
      subscribeTitles: subscribeArtifacts,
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
