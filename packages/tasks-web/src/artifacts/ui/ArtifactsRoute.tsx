import { useEffect } from "react";
import { useLocation, useNavigate } from "@tanstack/react-router";
import { ArrowLeftIcon } from "lucide-react";
import { useGT, useMessages } from "gt-react";

import { composerArtifactDragProps } from "../../../../../apps/web/src/components/chat/composerTaskDrag.ts";
import { usePrimaryEnvironmentId } from "../../../../../apps/web/src/state/environments.ts";
import { formatRelativeTimeLabel } from "@t3tools/client-runtime/relative-time";
import { FLOATING_ACTIONS_CLEARANCE_CLASS, FloatingActions } from "../../ui/FloatingActions.tsx";
import { ProjectIconCell, ProjectIconHeader } from "../../ui/ProjectIconCell.tsx";
import { TaskTagChips } from "../../ui/TaskTagChips.tsx";
import { WorkspaceViewLayout } from "../../ui/WorkspaceViewLayout.tsx";
import { type ScopedArtifact, showVersion, useArtifact } from "../artifactData.ts";
import { projectOf, useArtifactBrowser } from "../artifactLists.ts";
import { artifactKey, type ArtifactRef, parseArtifactKey } from "../artifactTabs.ts";
import { ArtifactAuthor } from "./ArtifactAuthor.tsx";
import { ArtifactContextMenu } from "./ArtifactContextMenu.tsx";
import { ArtifactListControls } from "./ArtifactFilterControls.tsx";
import { ArtifactGallery } from "./ArtifactGallery.tsx";
import { ArchivedMark, ArtifactRow, ArtifactVersionBadge, GuestMark } from "./ArtifactRow.tsx";
import { ArtifactListNote } from "./ArtifactsPanel.tsx";
import { ArtifactViewer } from "./ArtifactViewer.tsx";

const NO_TAGS: ReadonlySet<string> = new Set();

/** /artifacts lists every artifact; `?artifact=<key>` shows one across the whole page. */
export default function ArtifactsRoute() {
  const navigate = useNavigate();
  const primaryEnvironmentId = usePrimaryEnvironmentId();
  const search = useLocation({ select: (location) => location.search as Record<string, unknown> });
  const version = Number(search.v);
  const artifactRef =
    typeof search.artifact === "string"
      ? parseArtifactKey(search.artifact, primaryEnvironmentId)
      : null;
  if (artifactRef) {
    return (
      <ArtifactPage
        key={artifactKey(artifactRef)}
        artifactRef={artifactRef}
        version={Number.isInteger(version) && version > 0 ? version : null}
      />
    );
  }
  return (
    <ArtifactsTable
      onOpen={(artifact) =>
        void navigate({ to: "/artifacts", search: { artifact: artifactKey(artifact) } } as never)
      }
    />
  );
}

/** The page's own title bar names the artifact, as the tab does in the side panel. */
function ArtifactPage(props: {
  readonly artifactRef: ArtifactRef;
  readonly version: number | null;
}) {
  const gt = useGT();
  const navigate = useNavigate();
  const { artifactRef, version } = props;
  const { environmentId, id } = artifactRef;
  const { artifact } = useArtifact(artifactRef);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- the address picks the version once; the menu may then show another
  useEffect(() => showVersion({ environmentId, id }, version), [environmentId, id, version]);
  const back = () => void navigate({ to: "/artifacts", search: {} } as never);
  return (
    <WorkspaceViewLayout
      leadingAction={{
        ariaLabel: gt`Back to artifacts`,
        icon: <ArrowLeftIcon />,
        onClick: back,
      }}
      title={artifact?.title ?? gt`Artifact`}
      inset={false}
      onNavigateBack={back}
    >
      <ArtifactViewer artifactRef={artifactRef} />
    </WorkspaceViewLayout>
  );
}

function ArtifactsTable(props: { readonly onOpen: (artifact: ScopedArtifact) => void }) {
  const gt = useGT();
  const m = useMessages();
  const navigate = useNavigate();
  const browser = useArtifactBrowser(null);
  const { projectKey } = browser;
  const row = (artifact: ScopedArtifact) => {
    const project = projectOf(browser.projects, artifact);
    const { author, createdAt } = artifact.lastChange;
    return (
      <ArtifactContextMenu key={artifactKey(artifact)} artifact={artifact}>
        {(renameField) => (
          <tr
            className="cursor-pointer border-b border-border transition-colors hover:bg-muted/20"
            {...(renameField
              ? {}
              : { onClick: () => props.onOpen(artifact), ...composerArtifactDragProps(artifact) })}
            data-artifact-row={artifact.id}
          >
            {projectKey === null ? (
              <ProjectIconCell project={project?.favicon ?? null} name={project?.name ?? null} />
            ) : null}
            <td className="py-4 pr-4">
              {renameField ?? (
                <button
                  type="button"
                  className="block max-w-full truncate text-left font-medium text-foreground hover:underline"
                >
                  {artifact.title}
                </button>
              )}
            </td>
            <td className="px-4 py-3">
              <TaskTagChips tags={artifact.tags} triggerTags={NO_TAGS} />
            </td>
            <td className="px-4 py-3 text-muted-foreground">
              <span className="flex min-w-0 items-center gap-1.5">
                <ArtifactAuthor
                  author={author}
                  environmentId={artifact.environmentId}
                  size={16}
                  className="text-foreground"
                />
                <span className="shrink-0">{formatRelativeTimeLabel(createdAt, m)}</span>
                <ArchivedMark artifact={artifact} />
                <GuestMark artifact={artifact} />
              </span>
            </td>
            <td className="py-3 pl-4 text-right">
              <ArtifactVersionBadge artifact={artifact} />
            </td>
          </tr>
        )}
      </ArtifactContextMenu>
    );
  };
  // On a narrow window the same two buttons float within the thumb's reach.
  const toolbar = (
    <div className="flex min-w-0 flex-1 items-center justify-end gap-2 max-md:hidden">
      <ArtifactListControls browser={browser} />
    </div>
  );
  return (
    <WorkspaceViewLayout
      title={gt`Artifacts`}
      toolbar={toolbar}
      onNavigateBack={() => void navigate({ to: "/" } as never)}
    >
      <div className="fixed inset-x-0 bottom-0 z-20 md:hidden">
        <FloatingActions>
          <ArtifactListControls floating browser={browser} />
        </FloatingActions>
      </div>
      {browser.status !== "ready" ? (
        <ArtifactListNote browser={browser} />
      ) : browser.view === "grid" ? (
        <div className="pt-6 pb-18 max-sm:px-1 max-sm:pt-4">
          <ArtifactGallery size="page" artifacts={browser.artifacts} onOpen={props.onOpen} />
        </div>
      ) : (
        // The sidebar takes its share of the window, so the list's own width picks the layout.
        <div className="@container">
          <div className={`-mx-2 md:@2xl:hidden ${FLOATING_ACTIONS_CLEARANCE_CLASS}`}>
            {browser.artifacts.map((artifact) => (
              <ArtifactRow
                key={artifactKey(artifact)}
                artifact={artifact}
                project={projectOf(browser.projects, artifact)}
                onOpen={() => props.onOpen(artifact)}
              />
            ))}
          </div>
          <div className="py-6 max-md:hidden @max-2xl:hidden">
            <table className="w-full table-fixed border-collapse text-left text-sm">
              <thead className="border-b border-border text-muted-foreground">
                <tr>
                  {projectKey === null ? <ProjectIconHeader /> : null}
                  <th className="py-3 pr-4 font-medium">{gt`Title`}</th>
                  <th className="w-44 px-4 py-3 font-medium @4xl:w-56">{gt`Tags`}</th>
                  <th className="w-52 px-4 py-3 font-medium @4xl:w-64">{gt`Updated`}</th>
                  <th className="w-24 py-3 pl-4 text-right font-medium">{gt`Version`}</th>
                </tr>
              </thead>
              <tbody>{browser.artifacts.map(row)}</tbody>
            </table>
          </div>
        </div>
      )}
    </WorkspaceViewLayout>
  );
}
