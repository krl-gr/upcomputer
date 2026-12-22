import { useState } from "react";
import { MousePointerClickIcon } from "lucide-react";
import type { ScopedThreadRef } from "@t3tools/contracts";
import { artifactMarkdownLink, parseArtifactHref } from "@t3tools/tasks-contracts/v1";
import { useGT } from "gt-react";

import { AssistantMessageMarkdown } from "../../../../../apps/web/src/components/chat/AssistantMessageMarkdown.tsx";
import { Button } from "../../../../../apps/web/src/components/ui/button.tsx";
import { toastManager } from "../../../../../apps/web/src/components/ui/toast.tsx";
import { readLocalApi } from "../../../../../apps/web/src/localApi.ts";
import { errorText } from "../../bots/botData.tsx";
import { FLOATING_ACTIONS_CLEARANCE_CLASS, FloatingActions } from "../../ui/FloatingActions.tsx";
import { ListEmptyState } from "../../ui/ListEmptyState.tsx";
import {
  artifactStore,
  retryArtifact,
  type ScopedArtifact,
  showVersion,
  useArtifact,
  useArtifactPage,
  useLastValue,
  useShownVersion,
} from "../artifactData.ts";
import { artifactKey, type ArtifactRef } from "../artifactTabs.ts";
import { ArtifactAnnotation } from "./ArtifactAnnotation.tsx";
import { ArtifactFrame, type ArtifactPick } from "./ArtifactFrame.tsx";
import { ArtifactMenu, type ArtifactMenuPage, type ArtifactView } from "./ArtifactMenu.tsx";
import { ArtifactPill, ArtifactPillButton, PillDot } from "./ArtifactPill.tsx";
import { useOpenArtifact, useOpenSourceChat } from "./openArtifact.ts";

function LoadFailed(props: { readonly title: string; readonly onRetry: () => void }) {
  const gt = useGT();
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-3 px-6 py-10 text-center">
      <p className="text-sm font-medium text-foreground">{props.title}</p>
      <Button variant="outline" size="sm" onClick={props.onRetry}>{gt`Retry`}</Button>
    </div>
  );
}

/**
 * One artifact, edge to edge. There is no header: the tab or the page's title bar already names
 * it, and the rest sits behind one floating button, with a pill beside it for a temporary state.
 */
export function ArtifactViewer(props: {
  readonly artifactRef: ArtifactRef;
  /** The chat beside the viewer, where notes go. The full page has none. */
  readonly threadRef?: ScopedThreadRef;
}) {
  const gt = useGT();
  const { artifactRef } = props;
  const { artifact, missing, failed } = useArtifact(artifactRef);
  if (artifact) {
    return <Viewer key={artifactKey(artifact)} artifact={artifact} threadRef={props.threadRef} />;
  }
  if (failed) {
    return (
      <LoadFailed
        title={gt`This artifact didn't load`}
        onRetry={() => retryArtifact(artifactRef)}
      />
    );
  }
  if (!missing) return null;
  return (
    <ListEmptyState
      title={gt`This artifact isn't here`}
      hint={gt`It may belong to another computer, or that computer needs an update.`}
    />
  );
}

/** JSON as a code block, anything else as the Markdown it is. */
function dataText(data: string) {
  try {
    return `\`\`\`json\n${JSON.stringify(JSON.parse(data), null, 2)}\n\`\`\``;
  } catch {
    return data;
  }
}

function Viewer(props: {
  readonly artifact: ScopedArtifact;
  readonly threadRef: ScopedThreadRef | undefined;
}) {
  const gt = useGT();
  const { artifact, threadRef } = props;
  const { environmentId, id, currentVersion } = artifact;
  const shown = useShownVersion(artifact) ?? currentVersion;
  const old = shown !== currentVersion;
  const key = { environmentId, id, version: shown };
  const loaded = useArtifactPage(key);
  const page = useLastValue(loaded?.value);
  const { open: openArtifact } = useOpenArtifact();
  const openSourceChat = useOpenSourceChat(artifact, threadRef);
  const [menuPage, setMenuPage] = useState<ArtifactMenuPage>(null);
  const [view, setView] = useState<ArtifactView>("preview");
  const [annotating, setAnnotating] = useState(false);
  const [pick, setPick] = useState<ArtifactPick | null>(null);
  const [stage, setStage] = useState({ width: 0, height: 0 });
  const data = page?.version.data ?? null;
  const showsData = view === "data" && data !== null;

  /** Back to the plain page: the way out of every state but an old version. */
  const reset = () => {
    setAnnotating(false);
    setPick(null);
    setView("preview");
  };
  const show = (version: number | null) => {
    setAnnotating(false);
    setPick(null);
    showVersion(artifact, version === currentVersion ? null : version);
  };
  const restore = (version: number) => {
    void artifactStore.restore({ environmentId, id, version }, currentVersion).then(
      () => show(null),
      (error: unknown) =>
        toastManager.add({
          type: "error",
          title: gt`Couldn't restore v${{ version }}`,
          description: errorText(error, gt),
        }),
    );
  };
  const archive = () => {
    const archived = artifact.archivedAt === null;
    void artifactStore.setArchived(environmentId, id, archived).catch((error: unknown) =>
      toastManager.add({
        type: "error",
        title: archived ? gt`Couldn't archive the artifact` : gt`Couldn't unarchive the artifact`,
        description: errorText(error, gt),
      }),
    );
  };
  const followLink = (href: string) => {
    const link = parseArtifactHref(href);
    if (link) return openArtifact({ environmentId, ...link });
    if (!/^(https?:\/\/|mailto:)/i.test(href)) return;
    // The page has no way out of its own, so the person sees the whole address before it is used.
    const toast = toastManager.add({
      type: "info",
      title: gt`This page links to another site`,
      description: href,
      actionProps: {
        children: gt({ context: "button that opens a web address" })`Open`,
        onClick: () => {
          toastManager.close(toast);
          void readLocalApi()?.shell.openExternal(href);
        },
      },
    });
  };

  const done = (
    // Takes the focus, so Escape works at once.
    <ArtifactPillButton main autoFocus onClick={reset}>{gt`Done`}</ArtifactPillButton>
  );
  const pill = annotating ? (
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
        aria-label={gt`Version ${{ version: shown }}, show all versions`}
        onClick={() => setMenuPage("versions")}
      >
        <span className="tabular-nums">v{shown}</span>
      </ArtifactPillButton>
      <PillDot />
      <ArtifactPillButton main onClick={() => show(null)}>{gt`Back to latest`}</ArtifactPillButton>
    </ArtifactPill>
  ) : page && page.version.version !== shown && !loaded?.failed ? (
    <ArtifactPill state="updating">
      <span className="text-muted-foreground">{gt`Updating…`}</span>
    </ArtifactPill>
  ) : null;

  return (
    <div
      className="flex min-h-0 min-w-0 flex-1 text-foreground"
      onKeyDown={(event) => {
        if (event.key !== "Escape" || event.defaultPrevented) return;
        if (!annotating && !showsData) return;
        event.preventDefault();
        reset();
      }}
      data-artifact-viewer={id}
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
        {loaded?.failed && loaded.value === undefined ? (
          <LoadFailed
            title={gt`v${{ version: shown }} didn't load`}
            onRetry={() => artifactStore.pages.retry(key)}
          />
        ) : page === undefined ? null : showsData ? (
          <div className="min-h-0 flex-1 overflow-auto" data-artifact-data="">
            <AssistantMessageMarkdown
              text={dataText(data)}
              cwd={undefined}
              className={`px-4 pt-2 text-sm text-foreground ${FLOATING_ACTIONS_CLEARANCE_CLASS}`}
            />
          </div>
        ) : (
          <ArtifactFrame
            title={`${artifact.title} v${page.version.version}`}
            kind={artifact.kind}
            page={page}
            annotating={annotating}
            environmentId={environmentId}
            onState={(patch) =>
              artifactStore.saveState(
                { environmentId, id, version: page.version.version },
                patch,
                !old,
              )
            }
            onLink={followLink}
            onPick={setPick}
            onEscape={reset}
          />
        )}
        {annotating && pick && page && threadRef ? (
          <ArtifactAnnotation
            key={`${pick.selector}:${pick.rect.y}`}
            artifact={artifact}
            version={page.version.version}
            pick={pick}
            bounds={stage}
            threadRef={threadRef}
            onClose={reset}
          />
        ) : null}
        <FloatingActions>
          {pill}
          <ArtifactMenu
            artifact={artifact}
            shown={shown}
            change={page?.version.version === shown ? page.version : artifact.lastChange}
            page={menuPage}
            onPageChange={setMenuPage}
            view={data === null ? null : view}
            onViewChange={(next) => {
              reset();
              setView(next);
            }}
            onAnnotate={
              artifact.kind === "html" && threadRef
                ? () => {
                    reset();
                    setAnnotating(true);
                  }
                : null
            }
            onCopyLink={() =>
              void navigator.clipboard?.writeText(
                artifactMarkdownLink({ id, version: old ? shown : null }, artifact.title),
              )
            }
            onOpenChat={openSourceChat}
            onArchive={archive}
            onShow={show}
            onRestore={restore}
          />
        </FloatingActions>
      </div>
    </div>
  );
}
