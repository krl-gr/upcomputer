import { useRouterState } from "@tanstack/react-router";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import { UserPlusIcon } from "lucide-react";
import { useGT } from "gt-react";

import { useCanShareArtifacts } from "../../../../../apps/web/src/artifactGuestLinks/useCanShareArtifacts.ts";
import {
  type CommandPaletteActionItem,
  ITEM_ICON_CLASS,
} from "../../../../../apps/web/src/components/CommandPalette.logic.ts";
import {
  rightPanelHostRef,
  selectActiveRightPanelSurface,
  useRightPanelStore,
} from "../../../../../apps/web/src/rightPanelStore.ts";
import { usePrimaryEnvironmentId } from "../../../../../apps/web/src/state/environments.ts";
import { artifactOfTabSurface, type ArtifactRef, parseArtifactKey } from "../artifactTabs.ts";
import { openShareDialog } from "./guestShare.ts";

/** The artifact on the page, or in the open tab beside the chat. */
function useArtifactOnScreen(chatRef: ScopedThreadRef | null): ArtifactRef | null {
  const primaryEnvironmentId = usePrimaryEnvironmentId();
  const key = useRouterState({
    select: ({ location }) => {
      const { artifact } = location.search as Record<string, unknown>;
      return location.pathname === "/artifacts" && typeof artifact === "string" ? artifact : null;
    },
  });
  const surface = useRightPanelStore((state) =>
    chatRef === null
      ? null
      : selectActiveRightPanelSurface(state.byThreadKey, rightPanelHostRef(chatRef)),
  );
  if (key !== null) return parseArtifactKey(key, primaryEnvironmentId);
  return surface?.kind === "feature" ? artifactOfTabSurface(surface.featureSurfaceId) : null;
}

/** "Share artifact with guest" while an artifact is on screen and may be shared. */
export function useShareArtifactPaletteItem(
  chatRef: ScopedThreadRef | null,
): CommandPaletteActionItem | null {
  const gt = useGT();
  const artifact = useArtifactOnScreen(chatRef);
  const canShare = useCanShareArtifacts(artifact?.environmentId ?? ("" as EnvironmentId));
  if (artifact === null || !canShare) return null;
  return {
    kind: "action",
    value: "action:share-artifact-with-guest",
    searchTerms: ["share", "guest", "invite", "link", "artifact", "page"],
    title: gt`Share artifact with guest`,
    icon: <UserPlusIcon className={ITEM_ICON_CLASS} />,
    run: async () => openShareDialog(artifact),
  };
}
