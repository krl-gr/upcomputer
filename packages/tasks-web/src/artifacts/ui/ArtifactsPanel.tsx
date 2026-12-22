import { useMemo, useState } from "react";
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import { useGT } from "gt-react";

import type { ExperimentalWebRightPanelSurfaceProps } from "../../../../../apps/web/src/product/WebFeature.ts";
import { LIST_CLASS, LIST_SCROLL_CLASS } from "../../planner/ui/rowShell.ts";
import { FLOATING_ACTIONS_CLEARANCE_CLASS } from "../../ui/FloatingActions.tsx";
import { ListEmptyState } from "../../ui/ListEmptyState.tsx";
import { ProjectFilterSelect } from "../../ui/ProjectFilterSelect.tsx";
import { useSidebarProjectSnapshots } from "../../ui/useWorkspaceData.ts";
import { ArtifactFiltersButton, ArtifactListActions } from "./ArtifactFilterControls.tsx";
import { ArtifactGallery } from "./ArtifactGallery.tsx";
import { ArtifactRow } from "./ArtifactRow.tsx";
import { ArtifactViewer } from "./ArtifactViewer.tsx";
import { openArtifactTab } from "./openArtifact.ts";
import {
  DEFAULT_ARTIFACT_FILTERS,
  useArtifactFilters,
  useArtifactList,
  useArtifactListView,
  useArtifactProjects,
} from "./useArtifactList.ts";

/** The Artifacts entry of the right panel: pictures or rows, no header, its buttons floating. */
export default function ArtifactsPanel(props: ExperimentalWebRightPanelSurfaceProps) {
  const gt = useGT();
  const panelRef = useMemo(
    () => scopeThreadRef(props.environmentId, props.threadId),
    [props.environmentId, props.threadId],
  );
  const [filters, setFilters] = useArtifactFilters("panel");
  const [view, setView] = useArtifactListView();
  const [projectKey, setProjectKey] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const groups = useSidebarProjectSnapshots();
  const projects = useArtifactProjects();
  const projectName = groups.find((group) => group.projectKey === projectKey)?.displayName ?? null;
  const list = useArtifactList(filters, projectName, query);
  const narrowed =
    query !== "" ||
    projectName !== null ||
    filters.tags.length > 0 ||
    filters.archive !== DEFAULT_ARTIFACT_FILTERS.archive;
  return (
    <div className="relative flex min-h-0 min-w-0 flex-1 flex-col text-foreground">
      <ArtifactListActions query={query} onQueryChange={setQuery}>
        <ArtifactFiltersButton
          view={view}
          onViewChange={setView}
          filters={filters}
          onFiltersChange={setFilters}
          tags={list.tags}
          projectSelect={
            <ProjectFilterSelect
              projectGroups={groups}
              value={projectKey}
              onChange={setProjectKey}
            />
          }
          projectChosen={projectKey !== null}
          onReset={() => {
            setFilters(DEFAULT_ARTIFACT_FILTERS);
            setProjectKey(null);
          }}
        />
      </ArtifactListActions>
      <div className={LIST_SCROLL_CLASS}>
        <div
          className={`flex min-h-full flex-col ${LIST_CLASS} ${FLOATING_ACTIONS_CLEARANCE_CLASS}`}
        >
          {list.artifacts.length === 0 ? (
            narrowed ? (
              <ListEmptyState title={gt`No artifacts match the current filters`} />
            ) : (
              <ListEmptyState
                title={gt`No artifacts yet`}
                hint={gt`Ask a bot for a table, a comparison or a map. It shows up here and stays up to date.`}
              />
            )
          ) : view === "grid" ? (
            <div className="px-4 pt-2">
              <ArtifactGallery
                size="panel"
                artifacts={list.artifacts}
                onOpen={(id) => openArtifactTab(panelRef, { id, version: null })}
              />
            </div>
          ) : (
            list.artifacts.map((artifact) => (
              <ArtifactRow
                key={artifact.id}
                artifact={artifact}
                project={projects.get(artifact.projectName) ?? null}
                onOpen={() => openArtifactTab(panelRef, { id: artifact.id, version: null })}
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
  return <ArtifactViewer artifactId={props.instanceId} threadRef={threadRef} />;
}
