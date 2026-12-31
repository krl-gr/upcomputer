import { useSyncExternalStore } from "react";
import {
  type ArtifactGuestStatus,
  artifactGuestStatus,
} from "@t3tools/tasks-client/artifacts/guestLinks";
import type { Artifact } from "@t3tools/tasks-contracts/v1";
import { useGT } from "gt-react";

import { toastManager } from "../../../../../apps/web/src/components/ui/toast.tsx";
import { useDeadlinePassed } from "../../../../../apps/web/src/hooks/useDeadline.ts";
import { errorText } from "../../bots/botData.tsx";
import { artifactStore } from "../artifactData.ts";
import type { ArtifactRef } from "../artifactTabs.ts";

export function useArtifactGuestStatus(
  artifact: Pick<Artifact, "guestLink">,
): ArtifactGuestStatus | null {
  const { guestLink } = artifact;
  const expired = useDeadlinePassed(guestLink ? Date.parse(guestLink.expiresAt) : null);
  return artifactGuestStatus(artifact, expired);
}

export function useStopSharing() {
  const gt = useGT();
  return ({ environmentId, id }: ArtifactRef) =>
    void artifactStore.endGuestLink({ environmentId, id }).catch((error: unknown) =>
      toastManager.add({
        type: "error",
        title: gt`Couldn't stop sharing the artifact`,
        description: errorText(error, gt),
      }),
    );
}

export interface ShareRequest {
  readonly artifact: ArtifactRef;
}
let request: ShareRequest | null = null;
const listeners = new Set<() => void>();
const setRequest = (next: ShareRequest | null) => {
  request = next;
  for (const listener of listeners) listener();
};
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

/** Opens "Share with guest" for one artifact; the dialog itself is mounted once for the app. */
export const openShareDialog = ({ environmentId, id }: ArtifactRef) =>
  setRequest({ artifact: { environmentId, id } });
export const closeShareDialog = () => setRequest(null);
export const useShareRequest = () => useSyncExternalStore(subscribe, () => request);
