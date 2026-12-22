import { useMemo } from "react";
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import { useGT } from "gt-react";

import { Button } from "../../../../../apps/web/src/components/ui/button.tsx";
import type { ExperimentalWebRightPanelSurfaceProps } from "../../../../../apps/web/src/product/WebFeature.ts";
import { LIST_CLASS, LIST_SCROLL_CLASS } from "../../planner/ui/rowShell.ts";
import { FLOATING_ACTIONS_CLEARANCE_CLASS } from "../../ui/FloatingActions.tsx";
import { ListEmptyState } from "../../ui/ListEmptyState.tsx";
import { ProjectFilterSelect } from "../../ui/ProjectFilterSelect.tsx";
import type { ScopedArtifact } from "../artifactData.ts";
import { type ArtifactBrowser, projectOf, useArtifactBrowser } from "../artifactLists.ts";
import { artifactKey, parseArtifactKey } from "../artifactTabs.ts";
import { ArtifactFiltersButton, ArtifactListActions } from "./ArtifactFilterControls.tsx";
import { ArtifactGallery } from "./ArtifactGallery.tsx";
import { ArtifactRow } from "./ArtifactRow.tsx";
import { ArtifactViewer } from "./ArtifactViewer.tsx";
import { openArtifactTab } from "./openArtifact.ts";

/** What stands in place of the list while it has nothing to show. */
export function ArtifactListNote(props: { readonly browser: ArtifactBrowser }) {
  const gt = useGT();
  switch (props.browser.status) {
    case "failed":
      return (
        <div className="flex flex-1 flex-col items-center justify-center gap-3 px-6 py-10 text-center">
          <p className="text-sm font-medium text-foreground">{gt`Artifacts didn't load`}</p>
          <Button variant="outline" size="sm" onClick={props.browser.retry}>{gt`Retry`}</Button>
        </div>
      );
    case "no-match":
      return <ListEmptyState title={gt`No artifacts match the current filters`} />;
    case "empty":
      return (
        <ListEmptyState
          title={gt`No artifacts yet`}
          hint={gt`Ask a bot for a table, a comparison or a map. It shows up here and stays up to date.`}
        />
      );
    default:
      return null;
  }
}

/** The floating search and filters: the panel's, and the page's on a narrow window. */
export function ArtifactFloatingControls({ browser }: { readonly browser: ArtifactBrowser }) {
  return (
    <ArtifactListActions query={browser.query} onQueryChange={browser.setQuery}>
      <ArtifactFiltersButton
        view={browser.view}
        onViewChange={browser.setView}
        filters={browser.filters}
        onFiltersChange={browser.setFilters}
        tags={browser.tags}
        projectSelect={
          <ProjectFilterSelect
            projectGroups={browser.projectGroups}
            value={browser.projectKey}
            onChange={browser.setProjectKey}
          />
        }
        projectChosen={browser.projectKey !== null}
        onReset={browser.reset}
      />
    </ArtifactListActions>
  );
}

/** The Artifacts entry of the right panel: pictures or rows, no header, its buttons floating. */
export default function ArtifactsPanel(props: ExperimentalWebRightPanelSurfaceProps) {
  const panelRef = useMemo(
    () => scopeThreadRef(props.environmentId, props.threadId),
    [props.environmentId, props.threadId],
  );
  const browser = useArtifactBrowser("panel");
  const open = ({ environmentId, id }: ScopedArtifact) =>
    openArtifactTab(panelRef, { environmentId, id, version: null });
  return (
    <div className="relative flex min-h-0 min-w-0 flex-1 flex-col text-foreground">
      <ArtifactFloatingControls browser={browser} />
      <div className={LIST_SCROLL_CLASS}>
        <div
          className={`flex min-h-full flex-col ${LIST_CLASS} ${FLOATING_ACTIONS_CLEARANCE_CLASS}`}
        >
          {browser.status !== "ready" ? (
            <ArtifactListNote browser={browser} />
          ) : browser.view === "grid" ? (
            <div className="px-4 pt-2">
              <ArtifactGallery size="panel" artifacts={browser.artifacts} onOpen={open} />
            </div>
          ) : (
            browser.artifacts.map((artifact) => (
              <ArtifactRow
                key={artifactKey(artifact)}
                artifact={artifact}
                project={projectOf(browser.projects, artifact)}
                onOpen={() => open(artifact)}
              />
            ))
          )}
        </div>
      </div>
    </div>
  );
}

/** One artifact as a side-panel tab of its own. */
export function ArtifactTabPanel(
  props: ExperimentalWebRightPanelSurfaceProps & { readonly instanceId: string },
) {
  const threadRef = useMemo(
    () => scopeThreadRef(props.environmentId, props.threadId),
    [props.environmentId, props.threadId],
  );
  const artifactRef = parseArtifactKey(props.instanceId, props.environmentId);
  return artifactRef ? <ArtifactViewer artifactRef={artifactRef} threadRef={threadRef} /> : null;
}
