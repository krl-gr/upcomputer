import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import { type AnyRouter, useNavigate, useRouter } from "@tanstack/react-router";
import type { MouseEvent } from "react";

import { useClosedViewStore } from "../../../../../apps/web/src/closedViewStore.ts";
import { useComposerDraftStore } from "../../../../../apps/web/src/composerDraftStore.ts";
import {
  rightPanelHostRef,
  selectThreadRightPanelState,
  useRightPanelStore,
} from "../../../../../apps/web/src/rightPanelStore.ts";
import { resolveThreadRouteTarget } from "../../../../../apps/web/src/threadRoutes.ts";
import { artifactStore, type ScopedArtifact, showVersion } from "../artifactData.ts";
import {
  ARTIFACT_TAB_FAMILY,
  artifactKey,
  type ArtifactRef,
  type ArtifactTarget,
  artifactTabTitles,
} from "../artifactTabs.ts";

const surfaceOf = (ref: ArtifactRef) => `${ARTIFACT_TAB_FAMILY}:${artifactKey(ref)}`;

/** Opens the artifact's tab beside `chatRef`. One artifact has one tab, whatever the version. */
export function openArtifactTab(chatRef: ScopedThreadRef, target: ArtifactTarget) {
  const title = artifactStore
    .readList(target.environmentId)
    .artifacts.find((artifact) => artifact.id === target.id)?.title;
  if (title !== undefined) artifactTabTitles.remember(artifactKey(target), title);
  showVersion(target, target.version);
  useRightPanelStore.getState().openFeature(chatRef, surfaceOf(target));
}

/** Gives a tab opened from a link the key of the computer that turned out to have its artifact. */
export function moveArtifactTab(chatRef: ScopedThreadRef, from: ArtifactRef, to: ScopedArtifact) {
  artifactTabTitles.remember(artifactKey(to), to.title);
  const store = useRightPanelStore.getState();
  store.openFeature(chatRef, surfaceOf(to));
  const id = `feature:${surfaceOf(from)}` as const;
  store.closeSurface(chatRef, id);
  // Nobody closed that tab. Reopened, it would only move here again, and hide the ones they closed.
  useClosedViewStore.getState().forget({
    kind: "panel-tab",
    threadRef: rightPanelHostRef(chatRef),
    surface: { id, kind: "feature", featureSurfaceId: surfaceOf(from) },
  });
}

/**
 * Opens a new artifact beside its chat, or behind the tab the person already has open there. Nobody
 * clicked, so the cursor stays where the person types.
 */
export function openCreatedArtifact(chatRef: ScopedThreadRef, ref: ArtifactRef, title: string) {
  artifactTabTitles.remember(artifactKey(ref), title);
  const store = useRightPanelStore.getState();
  const hostRef = rightPanelHostRef(chatRef);
  const panel = selectThreadRightPanelState(store.byThreadKey, hostRef);
  store.openFeature(hostRef, surfaceOf(ref), true);
  if (panel.isOpen && panel.activeSurfaceId !== null)
    store.revealSurface(hostRef, panel.activeSurfaceId);
}

/** The chat on screen; a new chat counts from its first message, or from its draft. */
export function readChatOnScreen(router: AnyRouter): ScopedThreadRef | null {
  const target = resolveThreadRouteTarget(router.state.matches.at(-1)?.params ?? {});
  if (target?.kind !== "draft") return target?.threadRef ?? null;
  const draft = useComposerDraftStore.getState().getDraftSession(target.draftId);
  return draft ? (draft.promotedTo ?? scopeThreadRef(draft.environmentId, draft.threadId)) : null;
}

/** Opens an artifact beside the chat on screen, or on the Artifacts page where there is none. */
export function useOpenArtifact() {
  const router = useRouter();
  const navigate = useNavigate();
  const open = (target: ArtifactTarget) => {
    const chatRef = readChatOnScreen(router);
    if (chatRef) return openArtifactTab(chatRef, target);
    void navigate(artifactPageLink(target) as never);
  };
  return {
    open,
    /** The link itself goes to the page, so a modified or middle click opens it there. */
    linkProps: (target: ArtifactTarget) => ({
      ...artifactPageLink(target),
      onClick: (event: MouseEvent<HTMLAnchorElement>) => {
        if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
          return;
        event.preventDefault();
        open(target);
      },
    }),
  };
}

const artifactPageLink = (target: ArtifactTarget) => ({
  to: "/artifacts" as string,
  search: {
    artifact: artifactKey(target),
    ...(target.version === null ? {} : { v: target.version }),
  } as never,
});

/** Opens the chat the artifact came from; null when there is none, or it is `beside` already. */
export function useOpenSourceChat(
  artifact: ScopedArtifact,
  beside: ScopedThreadRef | undefined,
): (() => void) | null {
  const navigate = useNavigate();
  const { environmentId, sourceThreadId: threadId } = artifact;
  if (threadId === null) return null;
  if (beside?.environmentId === environmentId && beside.threadId === threadId) return null;
  return () =>
    void navigate({
      to: "/$environmentId/$threadId",
      params: { environmentId, threadId },
    } as never);
}
