import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { ScopedThreadRef } from "@t3tools/contracts";
import { useNavigate, useRouter } from "@tanstack/react-router";
import type { MouseEvent } from "react";

import { useComposerDraftStore } from "../../../../../apps/web/src/composerDraftStore.ts";
import { useRightPanelStore } from "../../../../../apps/web/src/rightPanelStore.ts";
import { resolveThreadRouteTarget } from "../../../../../apps/web/src/threadRoutes.ts";
import type { ArtifactLink } from "../model.ts";
import { readArtifact, showVersion } from "../prototype/store.ts";

/** The right-panel tab family of an artifact's own tab: `artifacts.artifact:<id>`. */
export const ARTIFACT_TAB_FAMILY = "artifacts.artifact";

export const artifactTabTitle = (id: string) => readArtifact(id)?.title;

/** Opens the artifact's tab beside `chatRef`. One artifact has one tab, whatever the version. */
export function openArtifactTab(chatRef: ScopedThreadRef, link: ArtifactLink) {
  showVersion(link.id, link.version);
  useRightPanelStore.getState().openFeature(chatRef, `${ARTIFACT_TAB_FAMILY}:${link.id}`);
}

/** Opens an artifact beside the chat on screen, or on the Artifacts page where there is none. */
export function useOpenArtifact() {
  const router = useRouter();
  const navigate = useNavigate();
  const chatRef = (): ScopedThreadRef | null => {
    const target = resolveThreadRouteTarget(router.state.matches.at(-1)?.params ?? {});
    if (target?.kind !== "draft") return target?.threadRef ?? null;
    const draft = useComposerDraftStore.getState().getDraftSession(target.draftId);
    return draft ? (draft.promotedTo ?? scopeThreadRef(draft.environmentId, draft.threadId)) : null;
  };
  const open = (link: ArtifactLink) => {
    const ref = chatRef();
    if (ref) return openArtifactTab(ref, link);
    showVersion(link.id, link.version);
    void navigate(artifactPageLink(link) as never);
  };
  return {
    open,
    linkProps: (link: ArtifactLink) => ({
      ...artifactPageLink(link),
      onClick: (event: MouseEvent<HTMLAnchorElement>) => {
        if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
          return;
        event.preventDefault();
        open(link);
      },
    }),
  };
}

const artifactPageLink = (link: ArtifactLink) => ({
  to: "/artifacts" as string,
  search: { artifact: link.id, ...(link.version === null ? {} : { v: link.version }) } as never,
});
