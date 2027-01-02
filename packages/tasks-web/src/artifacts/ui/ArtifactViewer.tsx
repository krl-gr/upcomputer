import { useState } from "react";
import { MousePointerClickIcon, UserIcon } from "lucide-react";
import { awayArtifactNotice } from "@t3tools/client-runtime/linked-artifact-notice";
import { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import {
  artifactDataMarkdown,
  type ArtifactPick,
} from "@t3tools/tasks-client/artifacts/pageMessages";
import { withGuestInput } from "@t3tools/tasks-client/artifacts/guestLinks";
import { parseTaskLinkHref } from "@t3tools/shared/taskLinks";
import { artifactMarkdownLink, parseArtifactHref } from "@t3tools/tasks-contracts/v1";
import { useGT, useMessages } from "gt-react";

import { useCanShareArtifacts } from "../../../../../apps/web/src/artifactGuestLinks/useCanShareArtifacts.ts";
import { AssistantMessageMarkdown } from "../../../../../apps/web/src/components/chat/AssistantMessageMarkdown.tsx";
import { Button } from "../../../../../apps/web/src/components/ui/button.tsx";
import { toastManager } from "../../../../../apps/web/src/components/ui/toast.tsx";
import { readLocalApi } from "../../../../../apps/web/src/localApi.ts";
import { useEnvironment } from "../../../../../apps/web/src/state/environments.ts";
import { useEnvironmentPresentation } from "../../../../../apps/web/src/state/presentation.ts";
import { errorText } from "../../bots/botData.tsx";
import { useTasksWebAccess } from "../../environmentApi.ts";
import { FLOATING_ACTIONS_CLEARANCE_CLASS, FloatingActions } from "../../ui/FloatingActions.tsx";
import { ListEmptyState } from "../../ui/ListEmptyState.tsx";
import { useOpenTask } from "../../ui/openTask.ts";
import {
  artifactStore,
  type ScopedArtifact,
  showVersion,
  useArtifact,
  useArtifactPage,
  useLastValue,
  useShownVersion,
} from "../artifactData.ts";
import { artifactKey, type ArtifactRef } from "../artifactTabs.ts";
import { openShareDialog, useArtifactGuestStatus, useStopSharing } from "../guest/guestShare.ts";
import { useGuestReview } from "../guest/useGuestReview.ts";
import { ArtifactAnnotation } from "./ArtifactAnnotation.tsx";
import { ArtifactFrame } from "./ArtifactFrame.tsx";
import { ArtifactMenu, type ArtifactMenuPage, type ArtifactView } from "./ArtifactMenu.tsx";
import { ArtifactPill, ArtifactPillButton, PillDot } from "./ArtifactPill.tsx";
import { useOpenArtifact, useOpenSourceChat } from "./openArtifact.ts";
import { useFollowPageLink } from "./useFollowPageLink.ts";
import { useToggleArchived } from "./useToggleArchived.ts";

/** A guest's words end in dots: the buttons after them must stay on screen. */
function GuestName(props: { readonly children: string }) {
  return (
    <>
      <UserIcon aria-hidden className="-ms-0.5 size-3.5 shrink-0 text-muted-foreground" />
      <span className="min-w-0 truncate">{props.children}</span>
    </>
  );
}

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
  const m = useMessages();
  const { artifact, missing, failed, retry } = useArtifact(artifactRef);
  const { isReady, presentation } = useEnvironmentPresentation(artifactRef.environmentId);
  if (artifact) {
    return <Viewer key={artifactKey(artifact)} artifact={artifact} threadRef={props.threadRef} />;
  }
  const away = isReady ? awayArtifactNotice(presentation) : null;
  if (away) return <ListEmptyState title={m(away.title)} hint={m(away.description)} />;
  if (failed) {
    return <LoadFailed title={gt`This artifact didn't load`} onRetry={retry} />;
  }
  if (!missing) return null;
  return (
    <ListEmptyState
      title={gt`This artifact isn't here`}
      hint={gt`It may belong to another computer, or that computer needs an update.`}
    />
  );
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
  const openTask = useOpenTask();
  const openSourceChat = useOpenSourceChat(artifact, threadRef);
  const toggleArchived = useToggleArchived();
  // An older server reads only plain links.
  const linksNameComputers =
    useEnvironment(environmentId)?.serverConfig?.environment.capabilities.linkedArtifacts === true;
  const [menuPage, setMenuPage] = useState<ArtifactMenuPage>(null);
  const [view, setView] = useState<ArtifactView>("preview");
  const [annotating, setAnnotating] = useState(false);
  const [pick, setPick] = useState<ArtifactPick | null>(null);
  const [stage, setStage] = useState({ width: 0, height: 0 });
  const data = page?.version.data ?? null;
  const showsData = view === "data" && data !== null;
  const canEdit = useTasksWebAccess(environmentId).canMutateTasks;
  const canShare = useCanShareArtifacts(environmentId);
  const guest = useArtifactGuestStatus(artifact);
  const review = useGuestReview(artifact);
  const stopSharing = useStopSharing();
  const openSite = useFollowPageLink((href) => void readLocalApi()?.shell.openExternal(href));
  // The guest's input goes with the latest version alone.
  const guestInput = old || page?.version.version !== shown ? null : review.input;

  /** Back to the plain page: the way out of every state but an old version. */
  const reset = () => {
    setAnnotating(false);
    setPick(null);
    setView("preview");
    review.close();
  };
  const show = (version: number | null) => {
    setAnnotating(false);
    setPick(null);
    review.close();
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
  const followLink = (href: string) => {
    const link = parseArtifactHref(href);
    if (link) return openArtifact({ environmentId, ...link });
    const task = parseTaskLinkHref(href);
    if (task) return openTask.open(EnvironmentId.make(task.environmentId), task.taskId);
    openSite(href);
  };

  const done = (
    // Takes the focus, so Escape works at once.
    <ArtifactPillButton main autoFocus onClick={reset}>{gt`Done`}</ArtifactPillButton>
  );
  const guestName = guest?.guestName ?? gt`Guest`;
  const pill = annotating ? (
    <ArtifactPill state="annotating">
      <MousePointerClickIcon aria-hidden className="-ms-0.5 size-3.5" />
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
  ) : guestInput ? (
    <ArtifactPill state="guest-review">
      <GuestName>{gt`What ${{ guestName }} did`}</GuestName>
      <PillDot />
      {canEdit ? (
        <>
          <ArtifactPillButton
            className="font-semibold"
            disabled={review.busy}
            onClick={() => review.decide("keep")}
          >{gt({ context: "button that keeps what a guest changed" })`Keep`}</ArtifactPillButton>
          <PillDot />
          <ArtifactPillButton disabled={review.busy} onClick={() => review.decide("discard")}>
            {gt`Discard`}
          </ArtifactPillButton>
          <PillDot />
        </>
      ) : null}
      {/* Last, where View was: a second click there must decide nothing. */}
      <ArtifactPillButton onClick={reset}>
        {gt({ context: "button that goes back to the owner's own page" })`Back`}
      </ArtifactPillButton>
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
  ) : guest?.kind === "changed" ? (
    <ArtifactPill state="guest-changed">
      <GuestName>{gt`${{ guestName }} changed this page`}</GuestName>
      <PillDot />
      <ArtifactPillButton
        className="font-semibold"
        disabled={review.busy}
        onClick={() => {
          reset();
          review.open();
        }}
      >{gt({ context: "button that shows what a guest changed" })`View`}</ArtifactPillButton>
    </ArtifactPill>
  ) : guest ? (
    <ArtifactPill state="guest-shared">
      <GuestName>
        {guest.guestName === null
          ? gt`Guest link active`
          : gt`Shared with ${{ guestName: guest.guestName }}`}
      </GuestName>
      {canEdit ? (
        <>
          <PillDot />
          <ArtifactPillButton onClick={() => stopSharing(artifact)}>
            {gt`Stop sharing`}
          </ArtifactPillButton>
        </>
      ) : null}
    </ArtifactPill>
  ) : null;

  return (
    <div
      className="flex min-h-0 min-w-0 flex-1 text-foreground"
      onKeyDown={(event) => {
        if (event.key !== "Escape" || event.defaultPrevented) return;
        if (!annotating && !showsData && !guestInput) return;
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
              text={artifactDataMarkdown(data)}
              cwd={undefined}
              className={`px-4 pt-2 text-sm text-foreground ${FLOATING_ACTIONS_CLEARANCE_CLASS}`}
            />
          </div>
        ) : (
          <ArtifactFrame
            // The guest's page is another one: it starts from what they did.
            key={guestInput ? `guest:${guestInput.linkId}:${guestInput.revision}` : "own"}
            title={`${artifact.title} v${page.version.version}`}
            kind={artifact.kind}
            page={guestInput ? withGuestInput(page, guestInput) : page}
            annotating={annotating}
            environmentId={environmentId}
            onState={(patch) => {
              // Only looked at: what runs here is not the owner's page.
              if (guestInput) return;
              artifactStore.saveState(
                { environmentId, id, version: page.version.version },
                patch,
                !old,
              );
            }}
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
                artifactMarkdownLink(
                  {
                    id,
                    version: old ? shown : null,
                    ...(linksNameComputers ? { environmentId } : {}),
                  },
                  artifact.title,
                ),
              )
            }
            guest={guest}
            onShare={
              canShare && artifact.archivedAt === null ? () => openShareDialog(artifact) : null
            }
            onStopSharing={canEdit && guest?.open ? () => stopSharing(artifact) : null}
            onOpenChat={openSourceChat}
            onArchive={() => toggleArchived(artifact)}
            onShow={show}
            onRestore={restore}
          />
        </FloatingActions>
      </div>
    </div>
  );
}
