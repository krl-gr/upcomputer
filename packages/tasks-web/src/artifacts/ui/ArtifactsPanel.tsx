import { useEffect, useMemo } from "react";
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import { useGT } from "gt-react";

import { Button } from "../../../../../apps/web/src/components/ui/button.tsx";
import type { ExperimentalWebRightPanelSurfaceProps } from "../../../../../apps/web/src/product/WebFeature.ts";
import { LIST_CLASS, LIST_SCROLL_CLASS } from "../../planner/ui/rowShell.ts";
import { FLOATING_ACTIONS_CLEARANCE_CLASS, FloatingActions } from "../../ui/FloatingActions.tsx";
import { ListEmptyState } from "../../ui/ListEmptyState.tsx";
import { type ScopedArtifact, useArtifact } from "../artifactData.ts";
import { type ArtifactBrowser, projectOf, useArtifactBrowser } from "../artifactLists.ts";
import { artifactKey, type ArtifactRef, parseArtifactKey } from "../artifactTabs.ts";
import { ArtifactListControls } from "./ArtifactFilterControls.tsx";
import { ArtifactGallery } from "./ArtifactGallery.tsx";
import { ArtifactRow } from "./ArtifactRow.tsx";
import { ArtifactViewer } from "./ArtifactViewer.tsx";
import { moveArtifactTab, openArtifactTab } from "./openArtifact.ts";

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

/** The Artifacts entry of the right panel: pictures or rows, no header, its buttons floating. */
export default function ArtifactsPanel(props: ExperimentalWebRightPanelSurfaceProps) {
  const panelRef = useMemo(
    () => scopeThreadRef(props.environmentId, props.threadId),
    [props.environmentId, props.threadId],
  );
  const browser = useArtifactBrowser(panelRef);
  const open = ({ environmentId, id }: ScopedArtifact) =>
    openArtifactTab(panelRef, { environmentId, id, version: null });
  return (
    <div className="relative flex min-h-0 min-w-0 flex-1 flex-col text-foreground">
      <FloatingActions>
        <ArtifactListControls floating browser={browser} />
      </FloatingActions>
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
  return artifactRef ? <ArtifactTab artifactRef={artifactRef} threadRef={threadRef} /> : null;
}

function ArtifactTab(props: {
  readonly artifactRef: ArtifactRef;
  readonly threadRef: ScopedThreadRef;
}) {
  const { artifactRef, threadRef } = props;
  const { artifact } = useArtifact(artifactRef);
  const elsewhere = artifact && artifact.environmentId !== artifactRef.environmentId;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- the panel's store names the tab after the computer, which only the servers' answers tell
  useEffect(() => {
    if (elsewhere) moveArtifactTab(threadRef, artifactRef, artifact);
  });
  return <ArtifactViewer artifactRef={artifactRef} threadRef={threadRef} />;
}
