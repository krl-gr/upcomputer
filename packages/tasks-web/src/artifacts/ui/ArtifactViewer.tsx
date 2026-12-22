import { useState } from "react";
import { MousePointerClickIcon, XIcon } from "lucide-react";
import type { ScopedThreadRef } from "@t3tools/contracts";
import { useGT } from "gt-react";

import { AssistantMessageMarkdown } from "../../../../../apps/web/src/components/chat/AssistantMessageMarkdown.tsx";
import { Button } from "../../../../../apps/web/src/components/ui/button.tsx";
import { FLOATING_ACTIONS_CLEARANCE_CLASS, FloatingActions } from "../../ui/FloatingActions.tsx";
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
import { ArtifactAuthor } from "./ArtifactAuthor.tsx";
import {
  ArtifactCompare,
  CompareLayoutToggle,
  type CompareLayout,
  type ComparePair,
} from "./ArtifactCompare.tsx";
import { ArtifactFrame, type ArtifactPick } from "./ArtifactFrame.tsx";
import { ArtifactMenu, type ArtifactMenuPage, type ArtifactView } from "./ArtifactMenu.tsx";
import { ArtifactPill, ArtifactPillButton, PillDot } from "./ArtifactPill.tsx";
import { useOpenSourceChat } from "./useOpenSourceChat.ts";
import { VersionList } from "./VersionHistory.tsx";

/**
 * One artifact, edge to edge. There is no header: the tab or the page's title bar already names
 * it, and the rest sits behind one floating button, with a pill beside it for a temporary state.
 */
export function ArtifactViewer(props: {
  readonly artifactId: string;
  /** The chat beside the viewer, where notes go. The full page has none. */
  readonly threadRef?: ScopedThreadRef;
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

function Viewer(props: { readonly artifact: Artifact; readonly threadRef?: ScopedThreadRef }) {
  const gt = useGT();
  const { artifact } = props;
  const shown = useShownVersion(artifact.id);
  const version = versionOf(artifact, shown);
  const latest = currentVersion(artifact);
  const old = version.number !== latest.number;
  const openSourceChat = useOpenSourceChat();
  const [menuPage, setMenuPage] = useState<ArtifactMenuPage>(null);
  const [view, setView] = useState<ArtifactView>("preview");
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [pair, setPair] = useState<ComparePair | null>(null);
  const [layout, setLayout] = useState<CompareLayout>("split");
  const [annotating, setAnnotating] = useState(false);
  const [pick, setPick] = useState<ArtifactPick | null>(null);
  const [stage, setStage] = useState({ width: 0, height: 0 });
  const drawer = variants.history === "drawer";
  const showsData = view === "data" && version.data !== undefined;

  const stopAnnotating = () => {
    setAnnotating(false);
    setPick(null);
  };
  /** Back to the plain page: the way out of every state but an old version. */
  const reset = () => {
    stopAnnotating();
    setPair(null);
    setView("preview");
  };
  const actions = {
    onShow: (number: number) => {
      stopAnnotating();
      setPair(null);
      showVersion(artifact.id, number === latest.number ? null : number);
    },
    onCompare: (from: number, to: number) => {
      reset();
      setPair({ from, to });
    },
    onRestore: (number: number) => {
      setPair(null);
      restoreVersion(artifact.id, number);
    },
  };

  const done = (
    // Takes the focus, so Escape works at once.
    <ArtifactPillButton main autoFocus onClick={reset}>{gt`Done`}</ArtifactPillButton>
  );
  const pill = pair ? (
    <ArtifactPill state="comparing">
      <CompareLayoutToggle value={layout} onChange={setLayout} />
      {done}
    </ArtifactPill>
  ) : annotating ? (
    <ArtifactPill state="annotating">
      <MousePointerClickIcon aria-hidden className="-ms-0.5 size-3.5 text-info-foreground" />
      {gt`Annotating`}
      <PillDot />
      {done}
    </ArtifactPill>
  ) : showsData ? (
    <ArtifactPill state="data">
      {gt`Data`}
      <PillDot />
      {done}
    </ArtifactPill>
  ) : old ? (
    <ArtifactPill state="old">
      <ArtifactPillButton
        aria-label={gt`Version ${{ version: version.number }}, show all versions`}
        onClick={() => (drawer ? setDrawerOpen(true) : setMenuPage("versions"))}
      >
        <span className="tabular-nums">v{version.number}</span>
      </ArtifactPillButton>
      <PillDot />
      <ArtifactPillButton
        main
        onClick={() => actions.onShow(latest.number)}
      >{gt`Back to latest`}</ArtifactPillButton>
    </ArtifactPill>
  ) : artifact.updating ? (
    <ArtifactPill state="updating">
      {/* Who and which version: the first lines of the menu say it. */}
      <span className="flex items-center gap-1.5 text-muted-foreground">
        <ArtifactAuthor author={artifact.updating} className="-ms-1 [&>span:last-child]:sr-only" />
        {gt`Updating…`}
      </span>
    </ArtifactPill>
  ) : null;

  return (
    <div
      className="flex min-h-0 min-w-0 flex-1 text-foreground"
      onKeyDown={(event) => {
        if (event.key !== "Escape" || event.defaultPrevented) return;
        if (!pair && !annotating && !showsData) return;
        event.preventDefault();
        reset();
      }}
      data-artifact-viewer=""
    >
      <div
        className="relative flex min-h-0 min-w-0 flex-1 flex-col"
        ref={(element) => {
          if (!element) return;
          const observer = new ResizeObserver(() =>
            setStage({ width: element.clientWidth, height: element.clientHeight }),
          );
          observer.observe(element);
          return () => observer.disconnect();
        }}
      >
        {pair ? (
          <ArtifactCompare
            artifact={artifact}
            pair={pair}
            layout={layout}
            onPairChange={setPair}
            onEscape={reset}
          />
        ) : showsData ? (
          <div className="min-h-0 flex-1 overflow-auto" data-artifact-data="">
            <AssistantMessageMarkdown
              text={`\`\`\`json\n${JSON.stringify(version.data, null, 2)}\n\`\`\``}
              cwd={undefined}
              className={`px-4 pt-2 text-sm text-foreground ${FLOATING_ACTIONS_CLEARANCE_CLASS}`}
            />
          </div>
        ) : (
          <ArtifactFrame
            artifact={artifact}
            version={version}
            annotating={annotating}
            onPick={setPick}
            onEscape={reset}
          />
        )}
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
        <FloatingActions>
          {pill}
          <ArtifactMenu
            artifact={artifact}
            version={version}
            page={menuPage}
            onPageChange={setMenuPage}
            view={view}
            onViewChange={(next) => {
              reset();
              setView(next);
            }}
            onAnnotate={
              artifact.kind === "html" && props.threadRef
                ? () => {
                    reset();
                    setAnnotating(true);
                  }
                : undefined
            }
            onCopyLink={() =>
              void navigator.clipboard?.writeText(
                `[${artifact.title}](${artifactHref({ id: artifact.id, version: old ? version.number : null })})`,
              )
            }
            onOpenChat={() => openSourceChat(artifact)}
            onArchive={() => setArchived(artifact.id, artifact.archivedAt === null)}
            onOpenDrawer={drawer ? () => setDrawerOpen(true) : undefined}
            {...actions}
          />
        </FloatingActions>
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
}
