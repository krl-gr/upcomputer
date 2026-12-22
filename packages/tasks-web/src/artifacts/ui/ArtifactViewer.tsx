import { type ReactNode, useState } from "react";
import {
  ArchiveIcon,
  ArchiveRestoreIcon,
  EllipsisIcon,
  HistoryIcon,
  LinkIcon,
  MousePointerClickIcon,
  PinIcon,
  RotateCcwIcon,
  XIcon,
} from "lucide-react";
import type { ScopedThreadRef } from "@t3tools/contracts";
import { useGT, useMessages } from "gt-react";

import { AssistantMessageMarkdown } from "../../../../../apps/web/src/components/chat/AssistantMessageMarkdown.tsx";
import { Button } from "../../../../../apps/web/src/components/ui/button.tsx";
import {
  Menu,
  MenuItem,
  MenuPopup,
  MenuSeparator,
  MenuTrigger,
} from "../../../../../apps/web/src/components/ui/menu.tsx";
import { SharedTooltipTrigger } from "../../../../../apps/web/src/components/ui/shared-tooltip.tsx";
import {
  ToggleGroup,
  ToggleGroupItem,
} from "../../../../../apps/web/src/components/ui/toggle-group.tsx";
import { cn } from "../../../../../apps/web/src/lib/utils.ts";
import { formatRelativeTimeLabel } from "../../../../../apps/web/src/timestampFormat.ts";
import { ProjectTile } from "../../ui/AgentTaskCard.tsx";
import { ListEmptyState } from "../../ui/ListEmptyState.tsx";
import { type Artifact, artifactHref, currentVersion, versionOf } from "../model.ts";
import {
  restoreVersion,
  setArchived,
  showVersion,
  useArtifact,
  useShownVersion,
  variants,
} from "../prototype/store.ts";
import { ArtifactAnnotation } from "./ArtifactAnnotation.tsx";
import { ArtifactAuthor, ArtifactUpdating } from "./ArtifactAuthor.tsx";
import {
  ArtifactCompare,
  CompareLayoutToggle,
  type CompareLayout,
  type ComparePair,
} from "./ArtifactCompare.tsx";
import { ArtifactFrame, type ArtifactPick } from "./ArtifactFrame.tsx";
import { ArtifactTags } from "./ArtifactRow.tsx";
import { useArtifactProject } from "./useArtifactList.ts";
import { VersionList, VersionMenu } from "./VersionHistory.tsx";

/** One artifact: its header, the version on screen, and what can be done with it. */
export function ArtifactViewer(props: {
  readonly artifactId: string;
  /** The chat beside the viewer, where notes go. The full page has none. */
  readonly threadRef?: ScopedThreadRef;
  /** The full page draws the header in its own title bar row. */
  readonly renderHeader?: (header: ReactNode, body: ReactNode) => ReactNode;
}) {
  const gt = useGT();
  const artifact = useArtifact(props.artifactId);
  if (!artifact) {
    return (
      <ListEmptyState
        title={gt`This artifact is gone`}
        hint={gt`It was deleted, or it lives on a computer that is not connected.`}
      />
    );
  }
  return <Viewer {...props} artifact={artifact} />;
}

function Viewer(props: {
  readonly artifact: Artifact;
  readonly threadRef?: ScopedThreadRef;
  readonly renderHeader?: (header: ReactNode, body: ReactNode) => ReactNode;
}) {
  const gt = useGT();
  const m = useMessages();
  const { artifact } = props;
  const shown = useShownVersion(artifact.id);
  const version = versionOf(artifact, shown);
  const latest = currentVersion(artifact);
  const old = version.number !== latest.number;
  const project = useArtifactProject(artifact.projectName);
  const [view, setView] = useState<"preview" | "data">("preview");
  const [historyOpen, setHistoryOpen] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(true);
  const [pair, setPair] = useState<ComparePair | null>(null);
  const [layout, setLayout] = useState<CompareLayout>("split");
  const [annotating, setAnnotating] = useState(false);
  const [pick, setPick] = useState<ArtifactPick | null>(null);
  const [stage, setStage] = useState({ width: 0, height: 0 });
  const drawer = variants.history === "drawer";

  const stopAnnotating = () => {
    setAnnotating(false);
    setPick(null);
  };
  const actions = {
    onShow: (number: number) => {
      stopAnnotating();
      setPair(null);
      showVersion(artifact.id, number === latest.number ? null : number);
    },
    onCompare: (from: number, to: number) => {
      stopAnnotating();
      setView("preview");
      setPair({ from, to });
    },
    onRestore: (number: number) => {
      setPair(null);
      restoreVersion(artifact.id, number);
    },
  };
  const copy = (pinned: boolean) =>
    void navigator.clipboard?.writeText(
      `[${artifact.title}](${artifactHref({ id: artifact.id, version: pinned ? version.number : null })})`,
    );

  const header = (
    <div className="@container/artifact flex min-w-0 flex-1 items-center gap-2.5">
      <ProjectTile project={project} name={artifact.projectName} />
      <div className="min-w-0 flex-1">
        <div className="flex min-w-0 items-center gap-1">
          <h2 className="truncate text-sm leading-5 font-medium text-foreground">
            {artifact.title}
          </h2>
          {drawer ? (
            <span className="ms-1 shrink-0 text-xs text-muted-foreground tabular-nums">
              v{version.number}
            </span>
          ) : (
            <span className="-my-1 shrink-0">
              <VersionMenu
                artifact={artifact}
                shown={version.number}
                open={historyOpen}
                onOpenChange={setHistoryOpen}
                {...actions}
              />
            </span>
          )}
        </div>
        <div className="flex min-w-0 items-center gap-1.5 text-xs leading-4 text-muted-foreground">
          {artifact.updating && !old ? (
            <ArtifactUpdating name={artifact.updating.name} next={latest.number + 1} />
          ) : (
            <>
              <ArtifactTags tags={artifact.tags} className="@max-md/artifact:hidden" />
              <ArtifactAuthor author={version.author} />
              <span className="shrink-0">
                {formatRelativeTimeLabel(version.createdAt, undefined, m)}
              </span>
            </>
          )}
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-1">
        {pair ? (
          <CompareLayoutToggle value={layout} onChange={setLayout} />
        ) : version.data !== undefined ? (
          <ToggleGroup
            className="me-1"
            aria-label={gt`Show the page or its data`}
            value={[view]}
            onValueChange={(value) => {
              const next = value[0];
              if (next !== "preview" && next !== "data") return;
              stopAnnotating();
              setView(next);
            }}
          >
            <ToggleGroupItem value="preview">{gt`Preview`}</ToggleGroupItem>
            <ToggleGroupItem value="data">{gt`Data`}</ToggleGroupItem>
          </ToggleGroup>
        ) : null}
        {drawer ? (
          <Button
            variant={drawerOpen ? "secondary" : "ghost"}
            size="icon-sm"
            aria-label={gt`Version history`}
            aria-pressed={drawerOpen}
            onClick={() => setDrawerOpen(!drawerOpen)}
          >
            <HistoryIcon />
          </Button>
        ) : null}
        {pair ? (
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={gt`Stop comparing`}
            onClick={() => setPair(null)}
          >
            <XIcon />
          </Button>
        ) : (
          <>
            <SharedTooltipTrigger
              render={
                <Button
                  variant={annotating ? "secondary" : "ghost"}
                  size="icon-sm"
                  aria-label={annotating ? gt`Stop annotating` : gt`Annotate`}
                  aria-pressed={annotating}
                  disabled={view === "data" || artifact.kind === "markdown"}
                  onClick={() => (annotating ? stopAnnotating() : setAnnotating(true))}
                />
              }
              label={
                annotating ? gt`Stop annotating (Esc)` : gt`Annotate: point at a part, tell the bot`
              }
            >
              <MousePointerClickIcon className={cn(annotating && "text-primary")} />
            </SharedTooltipTrigger>
            <Menu>
              <MenuTrigger
                render={<Button variant="ghost" size="icon-sm" aria-label={gt`More actions`} />}
              >
                <EllipsisIcon />
              </MenuTrigger>
              <MenuPopup align="end">
                <MenuItem onClick={() => copy(false)}>
                  <LinkIcon />
                  {gt`Copy link`}
                </MenuItem>
                <MenuItem onClick={() => copy(true)}>
                  <PinIcon />
                  {gt`Copy link to v${{ version: version.number }}`}
                </MenuItem>
                {old ? (
                  <MenuItem onClick={() => actions.onRestore(version.number)}>
                    <RotateCcwIcon />
                    {gt`Restore v${{ version: version.number }}`}
                  </MenuItem>
                ) : null}
                <MenuSeparator />
                <MenuItem onClick={() => setArchived(artifact.id, artifact.archivedAt === null)}>
                  {artifact.archivedAt === null ? <ArchiveIcon /> : <ArchiveRestoreIcon />}
                  {artifact.archivedAt === null ? gt`Archive` : gt`Unarchive`}
                </MenuItem>
              </MenuPopup>
            </Menu>
          </>
        )}
      </div>
    </div>
  );

  const body = (
    <div className="flex min-h-0 min-w-0 flex-1">
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        {old && pair === null ? (
          <div
            className="flex h-10 shrink-0 items-center gap-1 border-b border-border/60 bg-muted/40 ps-3 pe-2 text-xs"
            data-artifact-old-version=""
          >
            <span className="min-w-0 flex-1 truncate text-muted-foreground">
              {gt`Viewing v${{ version: version.number }}. The latest is v${{ latest: latest.number }}.`}
            </span>
            <Button
              variant="ghost"
              size="xs"
              onClick={() => actions.onCompare(version.number, latest.number)}
            >{gt`Compare`}</Button>
            <Button
              variant="ghost"
              size="xs"
              onClick={() => actions.onRestore(version.number)}
            >{gt`Restore`}</Button>
            <Button
              variant="outline"
              size="xs"
              onClick={() => actions.onShow(latest.number)}
            >{gt`Back to latest`}</Button>
          </div>
        ) : null}
        {pair ? (
          <ArtifactCompare artifact={artifact} pair={pair} layout={layout} onPairChange={setPair} />
        ) : view === "data" && version.data !== undefined ? (
          <div className="min-h-0 flex-1 overflow-auto" data-artifact-data="">
            <AssistantMessageMarkdown
              text={`\`\`\`json\n${JSON.stringify(version.data, null, 2)}\n\`\`\``}
              cwd={undefined}
              className="px-4 py-2 text-sm text-foreground"
            />
          </div>
        ) : (
          <div
            className="relative flex min-h-0 flex-1 flex-col"
            ref={(element) => {
              if (!element) return;
              const observer = new ResizeObserver(() =>
                setStage({ width: element.clientWidth, height: element.clientHeight }),
              );
              observer.observe(element);
              return () => observer.disconnect();
            }}
          >
            <ArtifactFrame
              artifact={artifact}
              version={version}
              annotating={annotating}
              onPick={setPick}
            />
            {annotating && pick && props.threadRef ? (
              <ArtifactAnnotation
                key={`${pick.label}:${pick.rect.y}`}
                artifact={artifact}
                version={version.number}
                pick={pick}
                bounds={stage}
                threadRef={props.threadRef}
                onClose={stopAnnotating}
              />
            ) : null}
          </div>
        )}
      </div>
      {drawer && drawerOpen ? (
        <aside
          className="flex w-60 shrink-0 flex-col border-l border-border/60"
          aria-label={gt`Version history`}
        >
          <div className="flex h-9 shrink-0 items-center justify-between border-b border-border/60 ps-3 pe-1.5">
            <span className="text-xs font-medium text-muted-foreground">{gt`Versions`}</span>
            <Button
              variant="ghost"
              size="icon-xs"
              aria-label={gt`Close version history`}
              onClick={() => setDrawerOpen(false)}
            >
              <XIcon />
            </Button>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto p-1">
            <VersionList artifact={artifact} shown={version.number} {...actions} />
          </div>
        </aside>
      ) : null}
    </div>
  );

  return props.renderHeader ? (
    props.renderHeader(header, body)
  ) : (
    <div
      className="flex min-h-0 min-w-0 flex-1 flex-col text-foreground"
      onKeyDown={(event) => {
        if (event.key === "Escape" && annotating) stopAnnotating();
      }}
      data-artifact-viewer=""
    >
      <div className="flex shrink-0 items-center border-b border-border/60 px-3 py-2">{header}</div>
      {body}
    </div>
  );
}
